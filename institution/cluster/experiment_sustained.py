"""Sustained single-host process, fencing, replica and collateral experiments."""

import argparse
import hashlib
import json
import platform
import random
import sqlite3
import tempfile
import time
from pathlib import Path

from lab import Network, SYMBOLS, connect, digest, gateway, initialize, receive, standby
from collateral import state


def check(value, msg):
    if not value:
        raise AssertionError(msg)


def copydb(source, destination):
    db = connect(destination)
    source.backup(db)
    return db


def pctl(values, q):
    ordered = sorted(values)
    return round(
        ordered[min(len(ordered) - 1, (len(ordered) * q + 99) // 100 - 1)] / 1e6, 3
    )


def report_corruption(net, dirpath):
    results = {}
    cases = {
        "stored_outcome": "UPDATE log SET outcome='{}' WHERE symbol='ALPHA' AND seq=17",
        "client_index": "UPDATE log SET client=900001 WHERE symbol='ALPHA' AND seq=17",
        "missing_suffix": "DELETE FROM log WHERE symbol='ALPHA' AND seq=(SELECT MAX(seq) FROM log WHERE symbol='ALPHA')",
        "snapshot_book": "UPDATE snapshots SET book='[]' WHERE symbol='ALPHA'",
    }
    for case, sql in cases.items():
        path = str(dirpath / (case + ".db"))
        db = copydb(net.db, path)
        db.execute(sql)
        db.close()
        copy = Network(path, net.exe)
        try:
            _, reply = copy.promote("ALPHA")
            if case == "snapshot_book":
                check(reply.get("snapshot") == "discarded", "derived snapshot")
                results[case] = "discarded; native replay succeeded"
            else:
                check("error" in reply and not reply.get("ready"), case)
                results[case] = reply["error"]
            if case == "missing_suffix":
                follower = copy.start(standby, path)
                follower[0].send(("ALPHA", "catchup"))
                refusal = receive(*follower)
                check("error" in refusal, "replica claimed truncated source")
                results["replica_truncated_source"] = refusal["error"]
        finally:
            copy.close()
    replica = connect(net.path + ".replica")
    replica.execute("UPDATE replica SET outcome='{}' WHERE symbol='ALPHA' AND seq=17")
    replica.close()
    restarted = net.start(standby, net.path)
    restarted[0].send(("ALPHA", "status"))
    reply = receive(*restarted)
    check("error" in reply, "damaged replica prefix")
    results["replica_local_prefix"] = reply["error"]
    return results


def sustained(engine, seed, cycles, inspect_damage):
    rng = random.Random(seed)
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "source.db"
        initialize(str(path))
        net = Network(str(path), engine)
        try:
            for symbol in SYMBOLS:
                _, ready = net.promote(symbol)
                check(ready.get("ready"), "shard start")
            net.restart_gateway()
            replica = net.start(standby, str(path))
            receipts = {s: {} for s in SYMBOLS}
            sequence = {s: 0 for s in SYMBOLS}
            queued = {s: [[], []] for s in SYMBOLS}
            latencies = []
            lag_samples = []
            faults = []
            replay_ms = []

            def issue(symbol, op, side, price, qty, oid=None, fault=None):
                cid = sequence[symbol] + 1
                sequence[symbol] = cid
                row = [cid, op, cid if oid is None else oid, side, price, qty, 0, 0]
                start = time.perf_counter_ns()
                reply = net.deliver(symbol, row, fault)
                latencies.append(time.perf_counter_ns() - start)
                if fault:
                    return row, reply
                check(
                    reply.get("seq") == cid and reply["outcome"]["result"] == "ok",
                    "wrong command acknowledgment",
                )
                receipts[symbol][cid] = digest(reply["outcome"])
                return row, reply

            def observe_replica(symbol, max_batch):
                replica[0].send((symbol, "status"))
                old = receive(*replica)
                replica[0].send((symbol, "catchup", max_batch))
                new = receive(*replica)
                check(
                    old["lag"] >= 0
                    and new["seq"] == min(old["seq"] + max_batch, sequence[symbol]),
                    "bounded catchup",
                )
                lag_samples.append(
                    {
                        "instrument": symbol,
                        "source": sequence[symbol],
                        "lag_before": old["lag"],
                        "copied": new["seq"] - old["seq"],
                        "lag_after": new["lag"],
                    }
                )

            for symbol in SYMBOLS:
                for i in range(64):
                    side = i % 2
                    row, _ = issue(symbol, 0, side, 999900 if side == 0 else 1000100, 5)
                    queued[symbol][side].append(row[0])
            started = time.perf_counter()
            for i in range(cycles):
                for sym in SYMBOLS:
                    side = rng.randrange(2)
                    orders = queued[sym][side]
                    price = 999900 if side == 0 else 1000100
                    if rng.randrange(2):
                        oid = orders.pop(rng.randrange(len(orders)))
                        _, reply = issue(sym, 2, side, 0, 0, oid)
                        check(
                            reply["outcome"]["events"][-1]["kind"] == "cancelled",
                            "cancel result",
                        )
                    else:
                        oid = orders.pop(0)
                        _, reply = issue(sym, 1, 1 - side, 0, 5)
                        fills = [
                            e
                            for e in reply["outcome"]["events"]
                            if e["kind"] == "trade"
                        ]
                        check(
                            len(fills) == 1
                            and fills[0]["other"] == str(oid)
                            and fills[0]["qty"] == 5,
                            "independent FIFO victim",
                        )
                    row, reply = issue(sym, 0, side, price, 5)
                    orders.append(row[0])
                    check(len(reply["outcome"]["book"]) == 64, "resting population")
                if i + 1 in (cycles // 4, cycles // 2, cycles * 3 // 4):
                    observe_replica("ALPHA", 64)
                if i + 1 == cycles // 2:
                    old = net.routes["ALPHA"]
                    cutoff = sequence["ALPHA"] // 2
                    dead, info = net.promote("ALPHA", recovery_cut=cutoff)
                    dead[1].join(2)
                    check(
                        info.get("interrupted_at") == cutoff and dead[1].exitcode == 31,
                        "restart during native replay",
                    )
                    old[0].send(([900000, 0, 900000, 0, 999900, 5, 0, 0], None))
                    check(
                        receive(*old).get("error") == "stale writer",
                        "generation must remain fenced after interrupted recovery",
                    )
                    _, ready = net.promote("ALPHA")
                    check(
                        ready.get("seq") == sequence["ALPHA"], "replay recovered prefix"
                    )
                    replay_ms.append(round(ready["replay_ms"], 3))
                    net.restart_gateway()
                    faults.append(
                        {
                            "event": "recovery worker exited mid-replay",
                            "replayed_before_exit": cutoff,
                            "source_prefix": ready["seq"],
                            "exit": 31,
                        }
                    )
            elapsed = time.perf_counter() - started
            # A gateway can exit after sending but before receiving. Its delayed reply remains on the route.
            orphan, _ = issue("ALPHA", 0, 0, 999900, 5, fault="after_send")
            net.restart_gateway()
            normal, reply = issue("ALPHA", 0, 0, 999900, 5)
            check(
                reply["outcome"]["events"][0]["id"] == str(normal[0]),
                "old reply was routed to wrong client",
            )
            old = net.deliver("ALPHA", orphan)
            check(
                old.get("reconciled") and old["seq"] == orphan[0],
                "orphan reconciliation",
            )
            receipts["ALPHA"][old["seq"]] = digest(old["outcome"])
            faults.append(
                {
                    "event": "gateway exit with unread reply",
                    "committed": orphan[0],
                    "next_reply": normal[0],
                }
            )
            # Close one real local IPC channel in the gateway process. The other shard must keep processing.
            for _ in range(2):
                sample = [
                    sequence["ALPHA"] + 1,
                    0,
                    sequence["ALPHA"] + 1,
                    0,
                    999900,
                    5,
                    0,
                    0,
                ]
                reply = net.deliver("ALPHA", sample, "close_link")
                check(reply.get("error") == "link closed", "IPC channel closure")
                check("error" in net.deliver("ALPHA", sample), "send on closed route")
                issue("BETA", 0, 0, 999900, 5)
                net.restart_gateway()
                issue("ALPHA", 0, 0, 999900, 5)
            faults.append(
                {"event": "ALPHA IPC closure with BETA available", "cycles": 2}
            )
            # Observe opposite sides of the commit boundary in separate process deaths.
            for phase in ("before_commit", "after_commit"):
                row, unknown = issue("BETA", 0, 0, 999900, 5, fault=phase)
                check(
                    unknown.get("error") == "ambiguous response",
                    "unacknowledged boundary",
                )
                _, ready = net.promote("BETA")
                replay_ms.append(round(ready["replay_ms"], 3))
                net.restart_gateway()
                result = net.deliver("BETA", row)
                check(
                    result["seq"] == row[0]
                    and bool(result.get("reconciled")) == (phase == "after_commit"),
                    phase,
                )
                receipts["BETA"][row[0]] = digest(result["outcome"])
                faults.append(
                    {
                        "event": phase,
                        "original_receipt_retrieved": bool(result.get("reconciled")),
                    }
                )
            for symbol in SYMBOLS:
                observe_replica(symbol, 4096)
            discrepancies = 0
            for symbol in SYMBOLS:
                stored = {
                    seq: digest(json.loads(out))
                    for seq, out in net.db.execute(
                        "SELECT seq,outcome FROM log WHERE symbol=?", (symbol,)
                    )
                }
                discrepancies += sum(
                    stored.get(k) != v for k, v in receipts[symbol].items()
                ) + len(stored.keys() - receipts[symbol].keys())
            check(discrepancies == 0, "receipt mismatch")
            damage = report_corruption(net, Path(tmp)) if inspect_damage else {}
            return {
                "seed": seed,
                "cycles_per_symbol": cycles,
                "continuous_resting_orders_per_shard": 64,
                "compared_receipts": sum(map(len, receipts.values())),
                "receipt_discrepancies": discrepancies,
                "source_heads": sequence,
                "receipt_set_sha256": digest(receipts),
                "steady_loop_seconds_including_one_promotion": round(elapsed, 3),
                "timed_calls": len(latencies),
                "gateway_latency_ms": {
                    "p50": pctl(latencies, 50),
                    "p95": pctl(latencies, 95),
                    "p99": pctl(latencies, 99),
                    "max": round(max(latencies) / 1e6, 3),
                },
                "lag_samples": lag_samples,
                "replay_ms": replay_ms,
                "faults": faults,
                "damage_checks": damage,
            }
        finally:
            net.close()


def race(engine, rounds):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "collateral.db"
        initialize(str(path), risk=True)
        net = Network(str(path), engine)
        try:
            for s in SYMBOLS:
                net.promote(s)
            routes = {
                s: net.start(gateway, {s: net.routes[s][0]}, "cash-desk")
                for s in SYMBOLS
            }
            wins = {s: 0 for s in SYMBOLS}
            maximum = 0
            for i in range(rounds):
                order = [2 * i + 1, 0, 2 * i + 1, 0, 100000, 6, 0, 0]
                for s in SYMBOLS[:: 1 if i % 2 else -1]:
                    routes[s][0].send((s, order, None))
                replies = {s: receive(*routes[s]) for s in SYMBOLS}
                winners = [s for s, r in replies.items() if not r.get("error")]
                check(
                    len(winners) == 1
                    and any(
                        r.get("error") == "insufficient unreserved cash"
                        for r in replies.values()
                    ),
                    "cash double-spend",
                )
                winner = winners[0]
                wins[winner] += 1
                balance = state(net.db, "cash-desk", winner)
                check(
                    balance["reserved_cash"] == 600000
                    and balance["available_cash"] == 400000,
                    "atomic reservation",
                )
                maximum = max(maximum, balance["reserved_cash"])
                cancel = [order[0] + 1, 2, order[2], 0, 0, 0, 0, 0]
                routes[winner][0].send((winner, cancel, None))
                check(
                    receive(*routes[winner])["outcome"]["result"] == "ok",
                    "reservation release",
                )
            check(
                state(net.db, "cash-desk", "ALPHA")["available_cash"] == 1_000_000,
                "starting cash recovered",
            )
            # A transfer preserving total cash can still misallocate the individual balances.
            net.db.execute(
                "UPDATE wallets SET cash=cash+CASE actor WHEN 'cash-desk' THEN -100 ELSE 100 END"
            )
            _, reject = net.promote("ALPHA")
            check(
                "Collateral tables disagree" in reject.get("error", ""),
                "per-account reconstruction",
            )
            return {
                "races": rounds,
                "accepted_per_round": 1,
                "declined_per_round": 1,
                "wins": wins,
                "initial_cash_units": 1_000_000,
                "max_reserved_units": maximum,
                "allocation_damage_detected": reject["error"],
                "price_scale": 10000,
            }
        finally:
            net.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--engine", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--cycles", type=int, default=850)
    args = p.parse_args()
    engine = args.engine.resolve()
    if not 40 <= args.cycles <= 1000:
        p.error("cycles must be in 40..1000")
    binary_digest = hashlib.sha256(engine.read_bytes()).hexdigest()
    trials = []
    for i, seed in enumerate((615, 616, 617)):
        trials.append(sustained(engine, seed, args.cycles, i == 0))
        print("seed", seed, "passed", flush=True)
    result = {
        "experiment": "single-host-sustained-recovery-v2",
        "system": platform.system(),
        "machine": platform.machine(),
        "python": platform.python_version(),
        "sqlite": sqlite3.sqlite_version,
        "engine_sha256": binary_digest,
        "trials": trials,
        "collateral": race(engine, 64),
    }
    check(
        hashlib.sha256(engine.read_bytes()).hexdigest() == binary_digest,
        "engine binary changed during execution",
    )
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print("collateral races passed")
