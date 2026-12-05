"""Matched client-frame profiles and an isolated full-sync group-commit comparison."""

import cProfile
import json
import pstats
import sqlite3
import statistics
import tempfile
import time
import tracemalloc
from pathlib import Path
from gateway import ROOT
from study import orderfix
from wire import OUCH, ITCH, enter, parse_fix, unpack, binary
from feed import Consumer, datagram


def run():
    fix = orderfix(2, "D", 1)
    ouch = enter(1, "B", 8, 1000000)
    add = dict(
        Locate=1,
        Tracking=1,
        Timestamp=34200000000000,
        OrderReference=1,
        Side="B",
        Quantity=8,
        Symbol="ORBT",
        Price=1000000,
    )
    raw = binary(ITCH, "A", add)

    def consume():
        c = Consumer()
        c.deliver(datagram(1, raw))

    functions = {
        "FIX parse + field offsets": lambda: parse_fix(fix),
        "OUCH parse + field offsets": lambda: unpack(OUCH, ouch),
        "ITCH encode": lambda: binary(ITCH, "A", add),
        "ITCH consumer + initialization": consume,
    }
    timing = {}
    for name, fn in functions.items():
        for _ in range(50):
            fn()
        values = []
        for _ in range(5):
            t = time.perf_counter_ns()
            for _ in range(3000):
                fn()
            values.append((time.perf_counter_ns() - t) // 3000)
        timing[name] = values

    def workload():
        for _ in range(1000):
            for fn in functions.values():
                fn()

    prof = cProfile.Profile()
    prof.runcall(workload)
    top = sorted(pstats.Stats(prof).stats.items(), key=lambda r: -r[1][2])[:12]
    stack = [
        dict(
            file=Path(k[0]).name,
            line=k[1],
            function=k[2],
            calls=v[1],
            selfSeconds=v[2],
            cumulativeSeconds=v[3],
        )
        for k, v in top
    ]
    tracemalloc.start()
    workload()
    current, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    trials = []
    with tempfile.TemporaryDirectory() as td:
        for r in range(5):
            for size in [1, 8] if r % 2 else [8, 1]:
                db = sqlite3.connect(Path(td) / f"group-{r}-{size}")
                db.execute("PRAGMA synchronous=FULL")
                db.execute("PRAGMA fullfsync=ON")
                db.execute("CREATE TABLE ack (n INTEGER PRIMARY KEY, frame BLOB)")
                start = time.perf_counter_ns()
                for i in range(0, 48, size):
                    with db:
                        db.executemany(
                            "INSERT INTO ack VALUES(?,?)",
                            [(j, fix) for j in range(i, i + size)],
                        )
                elapsed = time.perf_counter_ns() - start
                assert db.execute("SELECT COUNT(*) FROM ack").fetchone()[0] == 48
                db.close()
                trials.append(dict(run=r + 1, batch=size, records=48, ns=elapsed))
    data = dict(
        iterations=3000,
        warmup=50,
        runs=5,
        nsPerMessage=timing,
        cProfileSelfTime=stack,
        pythonTracedBytes=dict(current=current, peak=peak),
        groupCommit=trials,
    )
    (ROOT / "protocols/profile-results.json").write_text(
        json.dumps(data, indent=2) + "\n"
    )
    print({key: statistics.median(val) for key, val in timing.items()})


if __name__ == "__main__":
    run()
