"""Single-host durable exchange shards. Coordinator, gateway, shard and replica use local IPC."""

import argparse
import hashlib
import json
import math
import multiprocessing as mp
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
import tempfile
import time
from uuid import uuid4

if __package__:
    from . import collateral
else:
    import collateral

CTX = mp.get_context("spawn")
GENESIS = "0" * 64
SYMBOLS = ("ALPHA", "BETA")


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(encode(value).encode()).hexdigest()


def connect(path):
    db = sqlite3.connect(path, timeout=3, isolation_level=None)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=FULL")
    return db


def initialize(path, risk=False):
    db = connect(path)
    db.executescript("""
    CREATE TABLE head(symbol TEXT PRIMARY KEY, generation INTEGER, seq INTEGER, hash TEXT);
    CREATE TABLE log(symbol TEXT, seq INTEGER, client INTEGER, command TEXT, outcome TEXT, hash TEXT,
                     PRIMARY KEY(symbol,seq), UNIQUE(symbol,client));
    CREATE TABLE snapshots(symbol TEXT PRIMARY KEY, seq INTEGER, hash TEXT, book TEXT);
    """)
    db.executemany("INSERT INTO head VALUES (?,0,0,?)", [(s, GENESIS) for s in SYMBOLS])
    if risk:
        collateral.initialize(db, SYMBOLS)
    db.close()


class Native:
    def __init__(self, executable):
        self.process = subprocess.Popen(
            [executable],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            bufsize=1,
        )

    def command(self, fields):
        self.process.stdin.write(" ".join(map(str, fields)) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError("Native engine exited.")
        outcome = json.loads(line)
        if not {"result", "book", "events"} <= outcome.keys():
            raise RuntimeError("Unexpected native output.")
        return outcome

    def close(self):
        self.process.stdin.close()
        try:
            self.process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        self.process.stdout.close()


def replay(db, symbol, engine, progress=None):
    seq = 0
    previous = GENESIS
    for pos, client, cmd, answer, checksum in db.execute(
        "SELECT seq,client,command,outcome,hash FROM log WHERE symbol=? ORDER BY seq",
        (symbol,),
    ):
        fields = json.loads(cmd)
        if fields[0] != client:
            raise RuntimeError("Durable client ID differs from command.")
        actual = engine.command(fields)
        expected = digest([previous, pos, cmd, answer])
        if pos != seq + 1 or encode(actual) != answer or expected != checksum:
            raise RuntimeError("Log verification failed.")
        previous, seq = checksum, pos
        if progress:
            progress(pos)
    if db.execute("SELECT seq,hash FROM head WHERE symbol=?", (symbol,)).fetchone() != (
        seq,
        previous,
    ):
        raise RuntimeError("Durable head diverges from log.")
    snapshot = db.execute(
        "SELECT seq,hash,book FROM snapshots WHERE symbol=?", (symbol,)
    ).fetchone()
    snap_state = "absent"
    if snapshot:
        pos, checksum, book = snapshot
        record = db.execute(
            "SELECT hash,outcome FROM log WHERE symbol=? AND seq=?", (symbol, pos)
        ).fetchone()
        snap_state = (
            "verified"
            if record
            and record[0] == checksum
            and encode(json.loads(record[1])["book"]) == book
            else "discarded"
        )
    return seq, previous, snap_state


def shard(pipe, db_path, symbol, generation, exe, recovery_cut=None):
    db = connect(db_path)
    engine = Native(exe)
    risk_enabled = bool(
        db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='wallets'"
        ).fetchone()
    )
    try:
        start = time.perf_counter()
        db.execute("BEGIN")

        def recovery_step(pos):
            if pos == recovery_cut:
                pipe.send({"interrupted_at": pos})
                os._exit(31)

        seq, prev, snap = replay(
            db, symbol, engine, recovery_step if recovery_cut else None
        )
        if risk_enabled:
            collateral.verify(db)
        db.commit()
        pipe.send(
            {
                "ready": True,
                "seq": seq,
                "snapshot": snap,
                "replay_ms": (time.perf_counter() - start) * 1000,
            }
        )
        while True:
            request = pipe.recv()
            if request == "stop":
                break
            fields, failpoint = request[:2]
            actor = request[2] if len(request) >= 3 else None
            call_id = request[3] if len(request) == 4 else None

            def respond(body):
                pipe.send({"call": call_id, "body": body} if call_id else body)

            cmd = encode(fields)
            db.execute("BEGIN IMMEDIATE")
            active, head, checksum = db.execute(
                "SELECT generation,seq,hash FROM head WHERE symbol=?", (symbol,)
            ).fetchone()
            if active != generation:
                db.rollback()
                respond({"error": "stale writer"})
                continue
            if (head, checksum) != (seq, prev):
                raise RuntimeError("Writer state diverges.")
            row = db.execute(
                "SELECT seq,command,outcome FROM log WHERE symbol=? AND client=?",
                (symbol, fields[0]),
            ).fetchone()
            if row:
                same_owner = not risk_enabled or db.execute(
                    "SELECT actor FROM cmd_owners WHERE symbol=? AND client=?",
                    (symbol, fields[0]),
                ).fetchone() == (actor,)
                db.rollback()
                respond(
                    {"seq": row[0], "reconciled": True, "outcome": json.loads(row[2])}
                    if row[1] == cmd and same_owner
                    else {"error": "client ID conflict"}
                )
                continue
            if risk_enabled:
                try:
                    collateral.screen(db, actor, symbol, fields)
                except collateral.Declined as exc:
                    db.rollback()
                    respond({"error": str(exc)})
                    continue
            outcome = engine.command(fields)
            if risk_enabled:
                collateral.settle(db, actor, symbol, fields, outcome)
            seq += 1
            answer = encode(outcome)
            prev = digest([prev, seq, cmd, answer])
            db.execute(
                "INSERT INTO log VALUES(?,?,?,?,?,?)",
                (symbol, seq, fields[0], cmd, answer, prev),
            )
            db.execute(
                "UPDATE head SET seq=?,hash=? WHERE symbol=?", (seq, prev, symbol)
            )
            if seq % 4 == 0:
                db.execute(
                    "INSERT OR REPLACE INTO snapshots VALUES(?,?,?,?)",
                    (symbol, seq, prev, encode(outcome["book"])),
                )
            if failpoint == "before_commit":
                os._exit(27)
            db.commit()
            if failpoint == "after_commit":
                os._exit(28)
            respond({"seq": seq, "outcome": outcome})
    except (RuntimeError, ValueError, sqlite3.Error, OSError) as exc:
        try:
            pipe.send({"error": str(exc)})
        except OSError:
            pass
    except EOFError:
        pass
    finally:
        engine.close()
        db.close()
        pipe.close()


def standby(pipe, db_path):
    """Asynchronously copy verified committed outputs to a second local database."""
    source = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    replica = connect(db_path + ".replica")
    replica.execute(
        "CREATE TABLE IF NOT EXISTS replica(symbol TEXT,seq INTEGER,command TEXT,outcome TEXT,hash TEXT,PRIMARY KEY(symbol,seq))"
    )
    try:
        verified = set()
        while True:
            request = pipe.recv()
            if request == "stop":
                break
            symbol, operation = request[:2]
            limit = request[2] if len(request) > 2 else 4096
            try:
                if (
                    operation not in ("status", "catchup")
                    or type(limit) is not int
                    or not 1 <= limit <= 4096
                ):
                    raise ValueError("Invalid replica request.")
                if symbol not in verified:
                    seq, checksum = 0, GENESIS
                    for pos, cmd, answer, link in replica.execute(
                        "SELECT seq,command,outcome,hash FROM replica WHERE symbol=? ORDER BY seq",
                        (symbol,),
                    ):
                        if (
                            pos != seq + 1
                            or digest([checksum, pos, cmd, answer]) != link
                        ):
                            raise ValueError("Replica prefix integrity check failed.")
                        seq, checksum = pos, link
                    verified.add(symbol)
                tip = replica.execute(
                    "SELECT seq,hash FROM replica WHERE symbol=? ORDER BY seq DESC LIMIT 1",
                    (symbol,),
                ).fetchone()
                seq, checksum = tip or (0, GENESIS)
                source.execute("BEGIN")
                source_seq, source_hash = source.execute(
                    "SELECT seq,hash FROM head WHERE symbol=?", (symbol,)
                ).fetchone()
                if seq > source_seq or (
                    seq
                    and source.execute(
                        "SELECT hash FROM log WHERE symbol=? AND seq=?", (symbol, seq)
                    ).fetchone()
                    != (checksum,)
                ):
                    raise ValueError("Source history diverges from replica prefix.")
                if operation == "catchup":
                    target = min(seq + limit, source_seq)
                    replica.execute("BEGIN IMMEDIATE")
                    for pos, cmd, answer, link in source.execute(
                        "SELECT seq,command,outcome,hash FROM log WHERE symbol=? AND seq>? ORDER BY seq LIMIT ?",
                        (symbol, seq, limit),
                    ):
                        if (
                            pos != seq + 1
                            or digest([checksum, pos, cmd, answer]) != link
                        ):
                            raise ValueError("Replica observed a broken source chain.")
                        replica.execute(
                            "INSERT INTO replica VALUES(?,?,?,?,?)",
                            (symbol, pos, cmd, answer, link),
                        )
                        seq, checksum = pos, link
                    if seq != target or (seq == source_seq and checksum != source_hash):
                        raise ValueError("Source head disagrees with replicated rows.")
                    replica.commit()
                source.commit()
                pipe.send({"seq": seq, "hash": checksum, "lag": source_seq - seq})
            except (ValueError, sqlite3.Error) as exc:
                replica.rollback()
                source.rollback()
                pipe.send({"error": str(exc)})
    finally:
        source.close()
        replica.close()
        pipe.close()


def validate_fields(fields):
    if (
        not isinstance(fields, list)
        or len(fields) != 8
        or any(type(v) is not int for v in fields)
    ):
        return False
    cid, op, oid, side, price, qty, tif, peak = fields
    return (
        0 < cid <= 1_000_000
        and op in range(4)
        and 0 < oid <= 1_000_000
        and side in (0, 1)
        and 0 <= price <= 10_000_000
        and 0 <= qty <= 1000
        and tif in range(4)
        and 0 <= peak <= 1000
    )


def gateway(pipe, routes, actor=None):
    try:
        while True:
            req = pipe.recv()
            if req == "stop":
                break
            symbol, fields, fault = req
            if symbol not in routes or not validate_fields(fields):
                pipe.send({"error": "gateway rejected request"})
                continue
            if fault == "disconnect":
                pipe.send({"error": "route unavailable"})
                continue
            channel = routes[symbol]
            try:
                if fault == "close_link":
                    channel.close()
                    pipe.send({"error": "link closed"})
                    continue
                call_id = uuid4().hex
                channel.send((fields, fault, actor, call_id))
                if fault == "after_send":
                    os._exit(30)
                deadline = time.monotonic() + 5
                reply = {"error": "ambiguous response"}
                while time.monotonic() < deadline and channel.poll(
                    max(0, deadline - time.monotonic())
                ):
                    envelope = channel.recv()
                    if envelope.get("call") == call_id:
                        reply = envelope["body"]
                        break
            except (EOFError, OSError):
                pipe.send({"error": "ambiguous response"})
                continue
            if fault == "gateway_loss":
                os._exit(29)
            pipe.send(reply)
    except EOFError:
        pass
    finally:
        pipe.close()


def process(target, *args):
    client, server = CTX.Pipe()
    proc = CTX.Process(target=target, args=(server, *args))
    proc.start()
    server.close()
    return client, proc


def receive(pipe, proc, seconds=8):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        if pipe.poll(0.04):
            try:
                return pipe.recv()
            except (EOFError, OSError):
                break
        if not proc.is_alive():
            break
    return {"error": "ambiguous response"}


class Network:
    def __init__(self, path, exe):
        self.path = path
        self.exe = str(exe)
        self.db = connect(path)
        self.children = []
        self.routes = {}
        self.gate = None

    def start(self, target, *args):
        pair = process(target, *args)
        self.children.append(pair)
        return pair

    def promote(self, symbol, recovery_cut=None):
        gen = self.db.execute(
            "UPDATE head SET generation=generation+1 WHERE symbol=? RETURNING generation",
            (symbol,),
        ).fetchone()[0]
        pair = self.start(shard, self.path, symbol, gen, self.exe, recovery_cut)
        reply = receive(*pair)
        if reply.get("ready"):
            self.routes[symbol] = pair
        return pair, reply

    def restart_gateway(self, actor=None):
        if self.gate and self.gate[1].is_alive():
            self.gate[0].send("stop")
            self.gate[1].join(2)
        self.gate = self.start(
            gateway, {s: p[0] for s, p in self.routes.items()}, actor
        )

    def deliver(self, symbol, fields, fault=None):
        self.gate[0].send((symbol, fields, fault))
        return receive(*self.gate)

    def close(self):
        for pipe, proc in reversed(self.children):
            if proc.is_alive():
                try:
                    pipe.send("stop")
                except OSError:
                    pass
                proc.join(1)
            if proc.is_alive():
                proc.terminate()
                proc.join()
            pipe.close()
        self.db.close()


def experiment(exe):
    with tempfile.TemporaryDirectory() as root:
        path = str(Path(root) / "shards.db")
        initialize(path)
        net = Network(path, exe)
        try:
            return run(net)
        finally:
            net.close()


def run(net):
    events = []
    checks = []

    def event(kind, component, symbol, seq, detail, lag=0):
        events.append(
            {
                "step": len(events) + 1,
                "kind": kind,
                "component": component,
                "instrument": symbol,
                "sequence": seq,
                "lag": lag,
                "detail": detail,
            }
        )

    def check(name, outcome):
        if not outcome:
            raise AssertionError(name)
        checks.append(name)

    alpha, ready = net.promote("ALPHA")
    check("ALPHA shard process opened", ready.get("ready"))
    _, ready = net.promote("BETA")
    check("BETA shard process opened", ready.get("ready"))
    net.restart_gateway()
    monitor = net.start(standby, net.path)
    event(
        "started",
        "router",
        "ALPHA",
        0,
        "Gateway routes two symbols to independent native matching processes.",
    )

    # Fixed-point prices use a scale of 10,000, in a bounded single-symbol scenario.
    def cmd(i, side=0):
        return [i, 0, i, side, 1_000_000, 5, 0, 0]

    latency = []
    acknowledgments = {}
    for i in range(1, 17):
        start = time.perf_counter()
        reply = net.deliver("ALPHA", cmd(i, i % 2))
        latency.append((time.perf_counter() - start) * 1000)
        check_name = reply.get("seq") == i
        if not check_name:
            raise AssertionError(str(reply))
        acknowledgments[i] = encode(reply["outcome"])
    check(
        "sixteen ordered durable acknowledgments",
        len(acknowledgments) == 16
        and all(json.loads(r)["result"] == "ok" for r in acknowledgments.values()),
    )
    check(
        "native executions observed",
        any(
            e["kind"] == "trade"
            for r in acknowledgments.values()
            for e in json.loads(r)["events"]
        ),
    )
    monitor[0].send(("ALPHA", "status"))
    old = receive(*monitor)
    check("independent replica lag observed", old["seq"] == 0 and old["lag"] == 16)
    event(
        "committed",
        "ALPHA leader",
        "ALPHA",
        16,
        "Sixteen alternating limit commands acknowledged after durable commits.",
        old["lag"],
    )
    monitor[0].send(("ALPHA", "catchup"))
    replica = receive(*monitor)
    check(
        "standby caught up",
        replica["seq"] == 16
        and replica["lag"] == 0
        and replica["hash"]
        == net.db.execute("SELECT hash FROM head WHERE symbol='ALPHA'").fetchone()[0],
    )
    event(
        "caught up",
        "consumer",
        "ALPHA",
        replica["seq"],
        "A delayed consumer verifies the hash chain and copies 16 outcomes into its own local replica.",
    )
    check(
        "cross-instrument client IDs independent",
        net.deliver("BETA", cmd(1))["seq"] == 1,
    )
    event(
        "committed",
        "BETA leader",
        "BETA",
        1,
        "BETA accepts client ID 1 on its own sequence.",
    )
    check(
        "disconnect before send",
        net.deliver("ALPHA", cmd(17), "disconnect").get("error") == "route unavailable",
    )
    check(
        "id conflict refused",
        net.deliver("ALPHA", cmd(1, 0)).get("error") == "client ID conflict",
    )
    check(
        "duplicate returns original",
        net.deliver("ALPHA", cmd(1, 1)).get("reconciled") is True,
    )
    event(
        "reconciled",
        "gateway",
        "ALPHA",
        16,
        "Duplicate and conflicting payloads leave the durable sequence unchanged.",
    )
    # Gateway exits after receiving a committed result, before its own acknowledgement.
    check(
        "gateway crash hides reply",
        net.deliver("ALPHA", cmd(17), "gateway_loss").get("error")
        == "ambiguous response",
    )
    net.restart_gateway()
    reply = net.deliver("ALPHA", cmd(17))
    check("gateway crash reconciled", reply.get("reconciled") and reply["seq"] == 17)
    event(
        "restarted",
        "gateway",
        "ALPHA",
        17,
        "After gateway process exit, resending client ID 17 retrieves its durable outcome.",
    )
    # Corrupt only a derived snapshot; source journal is intact.
    net.db.execute("UPDATE snapshots SET book='corrupt' WHERE symbol='ALPHA'")
    updated, ready = net.promote("ALPHA")
    check("corrupt derived snapshot discarded", ready.get("snapshot") == "discarded")
    alpha[0].send((cmd(18), None))
    check(
        "old still-running process fenced",
        receive(*alpha).get("error") == "stale writer",
    )
    event(
        "fenced",
        "coordinator",
        "ALPHA",
        17,
        "Promotion advances the writer generation. The previous process refuses a new command.",
    )
    net.restart_gateway()
    event(
        "replayed",
        "ALPHA leader",
        "ALPHA",
        17,
        "Replacement verifies every native result and discards a corrupt derived snapshot.",
    )
    check(
        "unknown outcome on crash before commit",
        net.deliver("ALPHA", cmd(18), "before_commit").get("error")
        == "ambiguous response",
    )
    net.promote("ALPHA")
    net.restart_gateway()
    reply = net.deliver("ALPHA", cmd(18))
    check(
        "uncommitted command rolled back",
        reply.get("seq") == 18 and not reply.get("reconciled"),
    )
    event(
        "rolled back",
        "ALPHA leader",
        "ALPHA",
        18,
        "A crash before commit rolls back command 18; the retried command commits once.",
    )
    check(
        "unknown outcome on crash after commit",
        net.deliver("ALPHA", cmd(19), "after_commit").get("error")
        == "ambiguous response",
    )
    recovery_start = time.perf_counter()
    _, recovered = net.promote("ALPHA")
    net.restart_gateway()
    reply = net.deliver("ALPHA", cmd(19))
    recovery_ms = (time.perf_counter() - recovery_start) * 1000
    check(
        "committed command survived crash",
        reply.get("reconciled") and reply["seq"] == 19,
    )
    event(
        "recovered",
        "ALPHA leader",
        "ALPHA",
        19,
        "After a crash before acknowledgment, client ID 19 resolves to its original commit.",
    )
    rows = net.db.execute(
        "SELECT client,outcome FROM log WHERE symbol='ALPHA' ORDER BY seq"
    ).fetchall()
    lost = sum(1 for i, value in acknowledgments.items() if dict(rows).get(i) != value)
    duplicate = len(rows) - len(dict(rows))
    check(
        "acknowledged outcomes reconciled", lost == duplicate == 0 and len(rows) == 19
    )
    # Simulate damaged source history in a separate disposable copy.
    broken = net.path + ".corrupt"
    copy = connect(broken)
    net.db.backup(copy)
    copy.execute("DELETE FROM log WHERE symbol='ALPHA' AND seq=19")
    copy.close()
    broken_net = Network(broken, net.exe)
    try:
        _, failure = broken_net.promote("ALPHA")
        check(
            "truncated source log blocks recovery",
            failure.get("error") == "Durable head diverges from log.",
        )
    finally:
        broken_net.close()
    event(
        "halted",
        "recovery verifier",
        "ALPHA",
        19,
        "In a separate damaged database copy the durable head disagrees with the log. Startup fails closed.",
    )
    return {
        "id": "cluster-recovery-01",
        "title": "Recovering a lost acknowledgment",
        "environment": "Recorded local processes · synthetic orders",
        "contract": "One SQLite writer transaction compares the shard generation, persists the native output and advances the hash chain before acknowledgment.",
        "events": events,
        "checks": checks,
        "metrics": {
            "acknowledged_outcomes_checked": len(acknowledgments),
            "acknowledged_outcomes_lost": lost,
            "duplicate_logical_outcomes": duplicate,
            "recovery_ms": round(recovery_ms, 3),
            "last_replay_ms": round(recovered["replay_ms"], 3),
            "sequential_commands_per_second": round(16000 / sum(latency), 2),
            "p95_gateway_ms": round(
                sorted(latency)[math.ceil(0.95 * len(latency)) - 1], 3
            ),
            "latencies_ms": [round(n, 4) for n in latency],
            "max_observed_consumer_lag": old["lag"],
        },
        "platform": {
            "system": platform.system(),
            "machine": platform.machine(),
            "python": platform.python_version(),
            "sqlite": sqlite3.sqlite_version,
        },
        "limitations": [
            "Single-host filesystem and coordinator. SQLite serializes shard commits across symbols.",
            "The asynchronous replica uses a second database on the same host. Host or disk loss is outside the contract.",
            "Snapshots are verified derived books; recovery replays full commands to restore hidden engine state.",
            "Network disconnection is a controlled route interruption on local IPC. Timing samples are illustrative.",
        ],
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = experiment(args.engine.resolve())
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(len(report["checks"]), "recorded checks;", len(report["events"]), "events")
