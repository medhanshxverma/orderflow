"""A bounded, one-account research venue per protocol. All listeners bind an ephemeral IPv4 loopback port."""

import contextlib
import json
import re
import socket
import socketserver
import sqlite3
import subprocess
import time
from pathlib import Path
from threading import Thread

from feed import Consumer, Publisher, datagram
from wire import (
    ITCH,
    OUCH,
    binary,
    decimal,
    fix,
    parse_fix,
    price,
    receive,
    soup,
    uint,
    unpack,
)

ROOT = Path(__file__).resolve().parents[1]
clock = time.perf_counter_ns


def daystamp():
    return time.time_ns() % 86_400_000_000_000


class Venue:
    def __init__(self, rail, path):
        self.rail = rail
        self.engine = subprocess.Popen(
            [ROOT / "build/orderflow"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        )
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.db.execute("PRAGMA synchronous=FULL")
        self.db.execute("PRAGMA fullfsync=ON")
        self.db.execute(
            "CREATE TABLE records(n INTEGER PRIMARY KEY,command TEXT NOT NULL,result TEXT NOT NULL)"
        )
        self.feed = Publisher()
        self.consumer = Consumer()
        self.orders = {}
        self.alias = {}
        self.next_in = self.next_out = 1
        self.cmd = 0
        self.max_ref = 0
        self.logged = False
        self.replies = {}
        self.ouch_cache = {}
        self.samples = []
        self.captures = []
        self.errors = []
        self.connection = 0
        self.failed = False
        self.origin = clock()

    def close(self):
        self.engine.stdin.close()
        self.engine.wait(timeout=4)
        self.engine.stdout.close()
        self.db.close()

    def record(
        self,
        rail,
        payload,
        spans,
        kind,
        seq,
        direction,
        cmd=None,
        order=None,
        exec_id=None,
        measured_at=None,
    ):
        if len(self.captures) >= 100:
            return
        self.captures.append(
            dict(
                id=f"{self.rail.lower()}-{len(self.captures) + 1}",
                protocol=rail,
                kind=kind,
                sequence=seq,
                direction=direction,
                connection=f"{self.rail.lower()}-{self.connection}",
                elapsedNs=(measured_at if measured_at is not None else clock())
                - self.origin,
                command=cmd,
                order=order,
                execution=exec_id,
                hex=payload.hex(),
                fields=spans,
                validation="validated",
                scope=self.rail,
            )
        )

    def response(self, kind, fields):
        raw = fix(kind, self.next_out, fields, False)
        self.next_out += 1
        return raw

    def match(self, op, order, side, qty, px, marks):
        if self.failed or self.cmd >= 2040:
            raise ValueError("venue session capacity")
        if op != 2 and not (
            0 < qty < 1_000_000 and 100 <= px <= 100000000 and px % 100 == 0
        ):
            raise ValueError("order exceeds supported quantity or tick")
        self.cmd += 1
        c = [self.cmd, op, order, side, px, qty, 0, 0]
        marks["Validated"] = clock()
        try:
            self.engine.stdin.write(" ".join(map(str, c)) + "\n")
            self.engine.stdin.flush()
            f = json.loads(self.engine.stdout.readline())
            marks["Matched + IPC"] = clock()
            if f["result"] == "ok" and op == 0:
                self.orders[order] = dict(
                    side=side, qty=qty, cum=0, value=0, price=px, cl=order, alive=True
                )
            for e in f["events"]:
                if e["kind"] == "trade":
                    for k in ("id", "other"):
                        o = self.orders[int(e[k])]
                        o["cum"] += e["qty"]
                        o["value"] += e["qty"] * e["price"]
            live = {int(o["id"]) for o in f["book"]}
            for key, o in self.orders.items():
                o["alive"] = key in live
            published = self.feed.emit(c, f)
            for seq, pkt, e in published:
                self.consumer.deliver(datagram(seq, pkt))
                vals, spans = unpack(ITCH, pkt)
                self.record(
                    "ITCH",
                    pkt,
                    spans,
                    vals["Type"],
                    seq,
                    "venue → feed",
                    self.cmd,
                    int(e["other"] if e["kind"] == "trade" else e["id"]),
                    e["seq"] if e["kind"] == "trade" else None,
                )
            if self.consumer.book != self.feed.depth(f):
                raise RuntimeError("feed checkpoint diverged")
            marks["Accounting + feed"] = clock()
            with self.db:
                self.db.execute(
                    "INSERT INTO records VALUES(?,?,?)",
                    (self.cmd, json.dumps(c), json.dumps(f, separators=(",", ":"))),
                )
            marks["Durable commit"] = clock()
            return f
        except BaseException:
            self.failed = True
            raise

    def fix_order(self, f, marks):
        t = f[35]
        required = {
            "D": {11, 55, 54, 38, 40, 44, 60},
            "G": {11, 41, 55, 54, 38, 40, 44, 60},
            "F": {11, 41, 55, 54, 60},
        }[t]
        if (
            not required.issubset(f)
            or f[55] != "ORBT"
            or f[54] not in ("1", "2")
            or f.get(59, "0") != "0"
            or f.get(40, "2") != "2"
        ):
            raise ValueError("unsupported order fields")
        if set(f) - ({8, 9, 10, 35, 34, 49, 56, 52, 59} | required):
            raise ValueError("unsupported order tag")
        from datetime import datetime

        datetime.strptime(
            f[60], "%Y%m%d-%H:%M:%S.%f" if "." in f[60] else "%Y%m%d-%H:%M:%S"
        )
        side = int(f[54]) - 1
        cl = uint(f[11])
        if not cl or cl in self.alias:
            raise ValueError("client order identity")
        order = cl if t == "D" else self.alias.get(uint(f[41]))
        if t != "D" and (
            order is None
            or self.orders[order]["cl"] != uint(f[41])
            or self.orders[order]["side"] != side
        ):
            raise ValueError("original order identity")
        total = uint(f[38], 999999) if t != "F" else 0
        qty = total - (self.orders[order]["cum"] if t == "G" else 0)
        px = price(f[44]) if t != "F" else 0
        result = self.match({"D": 0, "G": 3, "F": 2}[t], order, side, qty, px, marks)
        if result["result"] != "ok":
            return [self.response("3", [(45, f[34]), (58, result["result"])])]
        o = self.orders[order]
        o["cl"] = cl
        self.alias[cl] = order
        if t == "G":
            o.update(qty=total, price=px)

        def report(ref, state, etype, seq, cum, value, qty=None, tradepx=None):
            row = self.orders[ref]
            tags = [
                (37, ref),
                (11, row["cl"]),
                (17, f"{self.cmd}-{seq}-{ref}"),
                (150, etype),
                (39, state),
                (55, "ORBT"),
                (54, row["side"] + 1),
                (151, 0 if state == "4" else row["qty"] - cum),
                (14, cum),
                (6, decimal(value // cum) if cum else "0"),
            ]
            if qty is not None:
                tags.extend([(32, qty), (31, decimal(tradepx))])
            return self.response("8", tags)

        trades = [e for e in result["events"] if e["kind"] == "trade"]
        before = {}
        for e in trades:
            for k in ("id", "other"):
                ref = int(e[k])
                if ref not in before:
                    before[ref] = [self.orders[ref]["cum"], self.orders[ref]["value"]]
                before[ref][0] -= e["qty"]
                before[ref][1] -= e["qty"] * e["price"]
        cum, val = before.get(order, [o["cum"], o["value"]])
        state = "4" if t == "F" else ("1" if cum else "0")
        reports = [report(order, state, {"D": "0", "F": "4", "G": "5"}[t], 0, cum, val)]
        for e in trades:
            for k in ("id", "other"):
                ref = int(e[k])
                roll = before[ref]
                roll[0] += e["qty"]
                roll[1] += e["qty"] * e["price"]
                reports.append(
                    report(
                        ref,
                        "2" if roll[0] == self.orders[ref]["qty"] else "1",
                        "F",
                        e["seq"],
                        *roll,
                        e["qty"],
                        e["price"],
                    )
                )
        return reports

    def handle(self, raw, marks):
        if self.failed:
            raise ValueError("venue stopped")
        prior = self.cmd
        if self.rail == "FIX":
            f, spans = parse_fix(raw)
            if (f[49], f[56]) != ("ORBIT", "LAB"):
                raise ValueError("session identity")
            n, t = uint(f[34]), f[35]
            if n < self.next_in:
                cached = self.replies.get(n)
                if not cached or cached[0] != raw:
                    raise ValueError("sequence outside retained exact retry")
                if t not in ("A", "5") and not self.logged:
                    raise ValueError("logon required")
                return cached[1]
            if n != self.next_in:
                raise ValueError("sequence gap")
            marks["Decoded"] = clock()
            if t == "A" and not self.logged and f.get(98) == "0" and f.get(108) == "30":
                self.logged = True
                replies = [self.response("A", [(98, 0), (108, 30)])]
            elif not self.logged:
                raise ValueError("logon required")
            elif t == "5":
                self.logged = False
                replies = [self.response("5", [])]
            elif t in ("0", "1"):
                if t == "1" and 112 not in f:
                    raise ValueError("TestReqID missing")
                replies = [] if t == "0" else [self.response("0", [(112, f[112])])]
            elif t in ("D", "F", "G"):
                try:
                    replies = self.fix_order(f, marks)
                except ValueError as exc:
                    replies = [self.response("3", [(45, n), (58, str(exc))])]
            else:
                replies = [self.response("3", [(45, n), (58, "unsupported message")])]
            self.next_in += 1
            self.replies[n] = (raw, replies)
            if len(self.replies) > 128:
                del self.replies[min(self.replies)]
            self.record(
                "FIX",
                raw,
                spans,
                t,
                n,
                "client → venue",
                self.cmd if self.cmd != prior else None,
                self.alias.get(int(f[11]), f.get(11))
                if f.get(11, "").isdigit()
                else None,
                measured_at=marks["Ingress"],
            )
            for pkt in replies:
                v, s = parse_fix(pkt)
                self.record(
                    "FIX",
                    pkt,
                    s,
                    v[35],
                    int(v[34]),
                    "venue → client",
                    self.cmd if self.cmd != prior else None,
                    v.get(37),
                    v.get(17) if v.get(150) == "F" else None,
                )
        else:
            if raw[2:3] != b"U":
                raise ValueError("expected unsequenced data")
            f, spans = unpack(OUCH, raw[3:])
            marks["Decoded"] = clock()
            t, ref = f["Type"], f["UserRefNum"]
            if t not in ("O", "X") or not ref or f["AppendageLength"]:
                raise ValueError("unsupported OUCH request")
            key = (t, ref)
            if key in self.ouch_cache:
                old, replies = self.ouch_cache[key]
                if old != raw:
                    raise ValueError("conflicting request")
                return replies
            if t == "O" and ref <= self.max_ref:
                raise ValueError("stale ref")
            if t == "O":
                self.max_ref = ref
            stamped = daystamp()
            fields = dict(Timestamp=stamped, UserRefNum=ref, AppendageLength=0)
            tags = []
            if t == "O":
                supported = (
                    f["Side"] in ("B", "S")
                    and (
                        f["Symbol"],
                        f["TimeInForce"],
                        f["Display"],
                        f["Capacity"],
                        f["Sweep"],
                        f["CrossType"],
                    )
                    == ("ORBT", "0", "Y", "A", "N", "N")
                    and bool(re.fullmatch(r"[A-Za-z0-9 ]{1,14}", f["ClOrdID"]))
                )
                try:
                    if not supported:
                        raise ValueError("unsupported order")
                    frame = self.match(
                        0, ref, "BS".index(f["Side"]), f["Quantity"], f["Price"], marks
                    )
                    if frame["result"] != "ok":
                        raise ValueError(frame["result"])
                except ValueError:
                    tags = [("J", dict(**fields, Reason=15, ClOrdID=f["ClOrdID"]))]
                else:
                    tags = [
                        (
                            "A",
                            dict(
                                f,
                                **{
                                    "Timestamp": stamped,
                                    "OrderReference": ref,
                                    "OrderState": "L",
                                },
                            ),
                        )
                    ]
                    for e in frame["events"]:
                        if e["kind"] == "trade":
                            for k, flag in [("id", "R"), ("other", "A")]:
                                tags.append(
                                    (
                                        "E",
                                        dict(
                                            fields,
                                            UserRefNum=int(e[k]),
                                            Quantity=e["qty"],
                                            Price=e["price"],
                                            Liquidity=flag,
                                            Match=e["seq"],
                                        ),
                                    )
                                )
            else:
                if f["Quantity"] != 0 or ref not in self.orders:
                    raise ValueError(
                        "only full cancellation of admitted reference supported"
                    )
                frame = self.match(2, ref, 0, 0, 0, marks)
                tags = [
                    ("C", dict(fields, Quantity=e["qty"], Reason="U"))
                    for e in frame["events"]
                    if e["kind"] == "cancelled"
                ]
            replies = [soup(binary(OUCH, name, v), False) for name, v in tags]
            self.ouch_cache[key] = (raw, replies)
            if len(self.ouch_cache) > 128:
                del self.ouch_cache[next(iter(self.ouch_cache))]

            def packet_record(pkt, v, s, way):
                self.record(
                    "OUCH",
                    pkt,
                    [
                        ["Packet length", 0, 2, str(len(pkt) - 2)],
                        ["Soup data type", 2, 1, chr(pkt[2])],
                    ]
                    + [[k, i + 3, l, x] for k, i, l, x in s],
                    v["Type"],
                    None,
                    way,
                    self.cmd if self.cmd != prior else None,
                    v["UserRefNum"],
                    v.get("Match"),
                    measured_at=marks["Ingress"] if way == "client → venue" else None,
                )

            packet_record(raw, f, spans, "client → venue")
            for pkt in replies:
                v, s = unpack(OUCH, pkt[3:])
                packet_record(pkt, v, s, "venue → client")
        marks["Serialized"] = clock()
        return replies


@contextlib.contextmanager
def serve(rail, path):
    venue = Venue(rail, path)

    class Handler(socketserver.StreamRequestHandler):
        def handle(self):
            venue.connection += 1
            self.request.settimeout(3)
            self.request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            self.request.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, 8192)
            venue.logged = False
            try:
                while True:
                    msg = receive(self.rfile)
                    if msg is None:
                        return
                    protocol, raw = msg
                    if protocol != rail:
                        raise ValueError("wrong protocol")
                    marks = {"Ingress": clock()}
                    packets = venue.handle(raw, marks)
                    for pkt in packets:
                        self.request.sendall(pkt)
                    marks["Ack sent"] = clock()
                    venue.samples.append(marks)
                    if len(venue.samples) > 8192:
                        raise ValueError("capture budget")
            except (ValueError, OSError, RuntimeError, sqlite3.Error) as exc:
                venue.errors.append(type(exc).__name__ + ": " + str(exc))

    with socketserver.TCPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.015}, daemon=True
        )
        thread.start()
        try:
            yield venue, server.server_address
        finally:
            server.shutdown()
            thread.join()
            venue.close()
