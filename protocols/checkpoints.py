"""Interrupt real writer processes at the versioned checkpoint transaction boundaries."""

import io
import json
import os
import resource
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from stream import operate

LIMITS = [64, 16, 12]


def command(i):
    if i % 4 == 1:
        return f"{i} 0 {i} 1 1000000 12 0 4"
    if i % 4 == 2:
        return f"{i} 0 {i} 0 1000000 6 0 0"
    if i % 4 == 3:
        return f"{i} 3 {i - 2} 1 1000100 5 0 0"
    return f"{i} 2 {i - 3} 1 0 0 0 0"


def call(db, lines=(), every=0, existing=False):
    output = io.StringIO()
    operate(
        db, LIMITS, lines, output, checkpoint_every=every, require_existing=existing
    )
    return output.getvalue()


def child(db, phase):
    def inject(point):
        if point == phase:
            os._exit(73)

    operate(
        db,
        LIMITS,
        ["state"] if phase == "restoring" else [command(32)],
        sys.stdout,
        checkpoint_every=32,
        require_existing=True,
        observe=inject,
    )


def study():
    with tempfile.TemporaryDirectory() as td:
        path = Path(td)
        base = path / "baseline.db"
        call(base, [command(i) for i in range(1, 32)])
        control = path / "control.db"
        shutil.copy(base, control)
        call(control, [command(32)])
        tail = [
            "state",
            command(32),
            command(31),
            "31 2 31 0 0 0 0 0",
            command(1),
            *(command(i) for i in range(33, 58)),
            "state",
        ]
        expected = call(control, tail)
        cases = []
        for phase in [
            "before_checkpoint",
            "state_created",
            "metadata_written",
            "prefix_pruned",
            "checkpoint_committed",
            "restoring",
        ]:
            dest = path / (phase + ".db")
            shutil.copy(base, dest)
            if phase == "restoring":
                call(dest, [command(32)], 32)
            proc = subprocess.run(
                [sys.executable, __file__, "child", str(dest), phase],
                capture_output=True,
            )
            assert proc.returncode == 73 and not proc.stdout, (phase, proc)
            assert call(dest, tail, existing=True) == expected, phase
            cases.append(phase)
        # A second checkpoint validates index rebuilding, archived IDs, rolling receipt window, halt and queue ties.
        mixed = [
            "1 0 1 1 1000000 12 0 4",
            "2 0 2 1 1000000 5 0 0",
            "3 0 3 0 1000000 4 0 0",
            "4 4 0 0 0 0 0 0",
        ]
        post = [
            "state",
            "5 0 5 0 1000000 8 0 0",
            "6 5 0 0 0 0 0 0",
            "7 0 7 0 1000000 9 0 0",
            "8 2 2 0 0 0 0 0",
            mixed[2],
            "state",
        ]
        for mode in [0, 4]:
            call(path / f"mixed{mode}", mixed, mode)
        assert call(path / "mixed0", post) == call(path / "mixed4", post, 4)
        corrupt = []
        for name, sql in [
            ("damaged state", "UPDATE checkpoint SET state='OFC1'"),
            ("damaged height", "UPDATE checkpoint SET n=n+1"),
            ("missing checkpoint", "DELETE FROM checkpoint"),
            ("truncated suffix", "DELETE FROM log WHERE n=34"),
            ("changed suffix", "UPDATE log SET command='33 4 0 0 0 0 0 0' WHERE n=33"),
        ]:
            dest = path / name
            shutil.copy(base, dest)
            call(dest, [command(i) for i in range(32, 35)], 32)
            with sqlite3.connect(dest) as db:
                db.execute(sql)
            try:
                call(dest, ["state"], existing=True)
            except (ValueError, RuntimeError):
                corrupt.append(name)
            else:
                raise AssertionError(name)
        try:
            call(path / "missing", existing=True)
        except ValueError:
            corrupt.append("missing journal")
        else:
            raise AssertionError("missing journal")
        records = []
        # 5 interleaved trials, 1,025 deterministic commands; per-trial subprocess spawn included.
        for rep in range(5):
            for interval in [0, 128] if rep % 2 == 0 else [128, 0]:
                dest = path / f"bench-{rep}-{interval}"
                batch = [command(i) for i in range(1, 1026)]
                start = time.perf_counter_ns()
                call(dest, batch, interval)
                build = time.perf_counter_ns() - start
                start = time.perf_counter_ns()
                state = call(dest, ["state"], existing=True)
                restore = time.perf_counter_ns() - start
                with sqlite3.connect(dest) as db:
                    n = db.execute("SELECT count(*) FROM log").fetchone()[0]
                    size = db.execute(
                        "SELECT coalesce(sum(length(state)),0) FROM checkpoint"
                    ).fetchone()[0]
                records.append(
                    dict(
                        run=rep + 1,
                        interval=interval,
                        commands=len(batch),
                        retained=n,
                        fileBytes=dest.stat().st_size,
                        checkpointBytes=size,
                        writeNs=build,
                        recoveryNs=restore,
                    )
                )
        return dict(
            crashExit=73,
            crashes=cases,
            corruptions=corrupt,
            mixedStateParity=True,
            trials=records,
            processHighWater=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            highWaterUnits="bytes" if sys.platform == "darwin" else "KiB",
        )


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "child":
        child(Path(sys.argv[2]), sys.argv[3])
    else:
        result = study()
        (ROOT / "protocols/checkpoint-results.json").write_text(
            json.dumps(result, indent=2) + "\n"
        )
        print(result["crashes"], result["corruptions"])
