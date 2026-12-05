"""Record loopback TCP sessions, UDP feed repair and measured stage boundaries."""

import contextlib
import csv
import hashlib
import json
import math
import platform
import resource
import socket
import subprocess
import sys
import tempfile
from pathlib import Path
from gateway import ROOT, clock, serve
from feed import udp_recovery
from partition import run as partition_run
from wire import OUCH, binary, fix, enter, utc, receive, soup


@contextlib.contextmanager
def client(address):
    with socket.create_connection(address, timeout=4) as conn:
        conn.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        with conn.makefile("rb") as reader:
            yield conn, reader


def turn(io, encode, count, split=False):
    c, r = io
    begin = clock()
    data = encode()
    encoded = clock()
    if split:
        for i in range(0, len(data), 3):
            c.sendall(data[i : i + 3])
    else:
        c.sendall(data)
    replies = [receive(r)[1] for _ in range(count)]
    return replies, dict(Start=begin, Encoded=encoded, Received=clock())


def orderfix(n, kind, ref, side="2", qty=6, px="100.00", original=None):
    fields = [(11, ref), (55, "ORBT"), (54, side), (60, utc())]
    if kind != "F":
        fields.extend([(40, "2"), (38, qty), (44, px)])
    if original is not None:
        fields.append((41, original))
    return fix(kind, n, fields)


def history_check(messages, path):
    binary_path = path / "itch-parser"
    subprocess.run(
        [
            "c++",
            "-std=c++20",
            "-O2",
            str(ROOT / "history/itch.cpp"),
            "-o",
            str(binary_path),
        ],
        check=True,
    )
    feed = path / "capture.itch"
    feed.write_bytes(b"".join(len(m).to_bytes(2, "big") + m for m in messages))
    return json.loads(subprocess.check_output([binary_path, feed, "--strict"]))


def scenario(rail, path):
    with serve(rail, path / (rail + "-sample.db")) as (v, addr):
        with client(addr) as io:
            if rail == "FIX":
                raw = bytes.fromhex(
                    json.loads((ROOT / "protocols/fix-fixture.json").read_text())["hex"]
                )
                turn(io, lambda: raw, 1, True)
                requests = [
                    (lambda: orderfix(2, "D", 101), 1),
                    (lambda: orderfix(3, "D", 102, "1", 2), 3),
                    (lambda: orderfix(4, "G", 103, "2", 5, original=101), 1),
                    (lambda: orderfix(5, "G", 104, "2", 6, "101.00", 103), 1),
                    (lambda: orderfix(6, "F", 105, original=104), 1),
                ]
                for fn, n in requests:
                    turn(io, fn, n, True)
                turn(io, lambda: fix("1", 7, [(112, "probe")]), 1)
                turn(io, lambda: fix("5", 8), 1)
            else:
                for ref, side, qty in [(201, "S", 9), (202, "B", 4), (203, "S", 1)]:
                    turn(
                        io,
                        lambda: soup(enter(ref, side, qty, 1000000)),
                        3 if ref == 202 else 1,
                        True,
                    )
                cancel = soup(
                    binary(
                        OUCH, "X", dict(UserRefNum=201, Quantity=0, AppendageLength=0)
                    )
                )
                turn(io, lambda: cancel, 1)
                turn(io, lambda: soup(enter(204, "B", 4, 102)), 1)
        with client(addr) as io:
            if rail == "FIX":
                turn(io, lambda: fix("A", 9, [(98, 0), (108, 30)]), 1)
                turn(io, lambda: fix("5", 10), 1)
            else:
                turn(io, lambda: cancel, 1)
        assert not v.errors, v.errors
    udp = udp_recovery(v.feed.messages, v.consumer.book)
    history = history_check(v.feed.messages, path)
    assert history["openOrders"] == len(v.consumer.book)
    return sorted(v.captures, key=lambda p: p["elapsedNs"]), dict(
        tcpConnections=v.connection,
        commands=v.cmd,
        feedFrames=len(v.feed.messages),
        nativeDepthChecks=sum("Durable commit" in s for s in v.samples),
        udp=udp,
        independentITCH=history,
    )


def summary(values):
    data = sorted(values)
    return {
        k: data[math.ceil(len(data) * p) - 1]
        for k, p in [("p50", 0.5), ("p95", 0.95), ("p99", 0.99), ("max", 1)]
    }


def benchmark(rail, path, repeat, pairs=25):
    sample = []
    with serve(rail, path / f"{rail}-{repeat}.db") as (v, addr):
        with client(addr) as io:
            if rail == "FIX":
                turn(io, lambda: fix("A", 1, [(98, 0), (108, 30)]), 1)
            for i in range((pairs + 4) * 2):
                ref = 100 + i
                side = "B" if i % 2 else "S"
                fn = (
                    (lambda: orderfix(i + 2, "D", ref, "1" if i % 2 else "2", 2))
                    if rail == "FIX"
                    else (lambda: soup(enter(ref, side, 2, 1000000)))
                )
                _, cl = turn(io, fn, 3 if i % 2 else 1)
                sample.append(cl)
        assert not v.errors, v.errors
    rows = []
    for i, (cl, sv) in enumerate(
        zip(sample, [x for x in v.samples if "Durable commit" in x], strict=True)
    ):
        if i < 8:
            continue
        stamps = {**cl, **sv}
        keys = [
            "Start",
            "Encoded",
            "Ingress",
            "Decoded",
            "Validated",
            "Matched + IPC",
            "Accounting + feed",
            "Durable commit",
            "Serialized",
            "Received",
        ]
        # TCP sendall return and client receipt can race. Serialization → receipt includes the send and socket read.
        stages = {key: stamps[key] - stamps[prev] for prev, key in zip(keys, keys[1:])}
        assert all(t >= 0 for t in stages.values())
        rows.append(
            dict(
                rail=rail,
                run=repeat,
                order=100 + i,
                workload="crossing" if i % 2 else "resting",
                total=cl["Received"] - cl["Start"],
                **stages,
            )
        )
    return rows


def host():
    def output(*cmd):
        return subprocess.check_output(cmd, text=True, cwd=ROOT).strip().splitlines()[0]

    return dict(
        hardware=output("sysctl", "-n", "machdep.cpu.brand_string")
        if platform.system() == "Darwin"
        else platform.machine(),
        os=platform.platform(),
        python=sys.version.split()[0],
        compiler=output("c++", "--version"),
        flags="-std=c++20 -O2",
        baseCommit=output("git", "rev-parse", "HEAD"),
        nativeSha256=hashlib.sha256(
            (ROOT / "build/orderflow").read_bytes()
        ).hexdigest(),
        seed=None,
        clock="perf_counter_ns on one host",
        warmup=8,
        runs=5,
        ordersPerRun=50,
        network="127.0.0.1 TCP_NODELAY, default receive buffer, 8 KiB requested server send buffer",
        persistence="SQLite rollback journal, synchronous FULL, fullfsync ON; one commit per accepted command",
    )


def run():
    with tempfile.TemporaryDirectory() as td:
        path = Path(td)
        packets = []
        traces = {}
        rows = []
        for rail in ["FIX", "OUCH"]:
            pkts, trace = scenario(rail, path)
            packets.extend(pkts)
            traces[rail] = trace
            for r in range(5):
                rows.extend(benchmark(rail, path, r + 1))
        dest = ROOT / "public/data/orbit-latency.csv"
        with dest.open("w", encoding="ascii", newline="") as out:
            w = csv.DictWriter(out, fieldnames=list(rows[0]))
            w.writeheader()
            w.writerows(rows)
        groups = []
        for rail in ["FIX", "OUCH"]:
            for workload in ["resting", "crossing"]:
                group = [
                    r for r in rows if r["rail"] == rail and r["workload"] == workload
                ]
                slow = max(group, key=lambda r: r["total"])
                normal = sorted(group, key=lambda r: r["total"])[len(group) // 2]
                metrics = {
                    k: summary([r[k] for r in group])
                    for k in ["total", *list(rows[0])[5:]]
                }
                groups.append(
                    dict(
                        rail=rail,
                        workload=workload,
                        count=len(group),
                        metrics=metrics,
                        tail=slow,
                        medianTrace=normal,
                    )
                )
        result = dict(
            version=1,
            partition=partition_run(),
            source="Synthetic ORBT · recorded loopback sessions",
            host=host(),
            packets=packets,
            traces=traces,
            latency=groups,
            raw={
                "file": dest.name,
                "sha256": hashlib.sha256(dest.read_bytes()).hexdigest(),
                "rows": len(rows),
            },
            rss=dict(
                value=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                unit="bytes" if sys.platform == "darwin" else "KiB",
                scope="study process high-water mark",
            ),
        )
        (ROOT / "public/data/orbit-protocol.json").write_text(
            json.dumps(result, separators=(",", ":")) + "\n"
        )
        print(
            json.dumps(
                dict(
                    packets=len(packets),
                    rows=len(rows),
                    p50_ns=[g["metrics"]["total"]["p50"] for g in groups],
                    traces=traces,
                ),
                indent=2,
            )
        )


if __name__ == "__main__":
    run()
