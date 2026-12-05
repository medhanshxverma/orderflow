import hashlib
import io
import json
import socket
import struct
import tempfile
import unittest
from pathlib import Path

from feed import Consumer, datagram
from gateway import ROOT, serve
from study import client, orderfix, turn
from wire import ITCH, OUCH, binary, enter, fix, parse_fix, price, receive, soup, unpack


class CodecTests(unittest.TestCase):
    def test_simplefix_logon(self):
        pkt = bytes.fromhex(
            json.loads((ROOT / "protocols/fix-fixture.json").read_text())["hex"]
        )
        fields, spans = parse_fix(pkt)
        self.assertEqual(fields[35], "A")
        self.assertEqual(sum(row[2] for row in spans), len(pkt))
        self.assertEqual(fix("A", 1, [(98, 0), (108, 30)], timestamp=fields[52]), pkt)

    def test_framing(self):
        good = fix("A", 1, [(98, 0), (108, 30)])
        for bad in [
            good[:-1],
            good.replace(b"ORBIT", b"ORBIX"),
            good.replace(b"9=63", b"9=62"),
            fix("A", 1, [(34, 2)]),
        ]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    parse_fix(bad)
        for bad in [b"\x10\x01", b"8=FIX.4.4\x019=4096\x01", good[:-9], b"\x00\x05UO"]:
            with self.assertRaises(ValueError):
                receive(io.BytesIO(bad))
        for px in ["0.00001", "NaN", "1e3", "-1", ".50"]:
            with self.assertRaises(ValueError):
                price(px)
        stream = io.BytesIO(good + good)
        self.assertEqual(receive(stream), receive(stream))
        self.assertIsNone(receive(stream))

    def test_independent_ouch_layout(self):
        raw = struct.pack(
            ">cIcI8sQccccc14sH",
            b"O",
            42,
            b"B",
            19,
            b"ORBT    ",
            998800,
            b"0",
            b"Y",
            b"A",
            b"N",
            b"N",
            b"42            ",
            0,
        )
        self.assertEqual(enter(42, "B", 19, 998800), raw)
        fields, spans = unpack(OUCH, raw)
        self.assertEqual(
            (len(raw), fields["Price"], spans[5][1:3]), (47, 998800, [18, 8])
        )
        self.assertEqual(soup(raw)[:3], b"\x000U")
        for bad in [b"", b"O", raw + b" ", raw[:5] + b"\x00" + raw[6:]]:
            with self.assertRaises(ValueError):
                unpack(OUCH, bad)

    def test_udp_validates_before_applying(self):
        payload = binary(
            ITCH,
            "A",
            dict(
                Locate=1,
                Tracking=1,
                Timestamp=1,
                OrderReference=8,
                Side="B",
                Quantity=7,
                Symbol="ORBT",
                Price=90000,
            ),
        )
        c = Consumer()
        self.assertEqual(c.deliver(datagram(2, payload)), "gap")
        for bad in [b"bad", datagram(1, payload)[:-2]]:
            with self.assertRaises(ValueError):
                c.deliver(bad)
        self.assertEqual(c.high, 0)
        c.deliver(datagram(1, payload))
        self.assertEqual(c.deliver(datagram(1, payload)), "duplicate")
        too_many = binary(
            ITCH,
            "X",
            dict(Locate=1, Tracking=2, Timestamp=2, OrderReference=8, Quantity=8),
        )
        with self.assertRaises(ValueError):
            c.deliver(datagram(2, too_many))
        self.assertEqual((c.high, c.book[8]), (1, ("B", 90000, 7)))


class SessionTests(unittest.TestCase):
    def test_sequence_retry_and_disconnect(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            serve("FIX", Path(tmp) / "journal") as (v, addr),
        ):
            with client(addr) as io:
                turn(io, lambda: fix("A", 1, [(98, 0), (108, 30)]), 1)
                encoded = orderfix(2, "D", 9)
                first, _ = turn(io, lambda: encoded, 1, True)
                again, _ = turn(io, lambda: encoded, 1)
                self.assertEqual(first, again)
            with client(addr) as io:
                turn(io, lambda: fix("A", 3, [(98, 0), (108, 30)]), 1)
                replay, _ = turn(io, lambda: encoded, 1)
                self.assertEqual(first, replay)
                io[0].sendall(fix("1", 6, [(112, "gap")]))
                self.assertIsNone(receive(io[1]))
            self.assertEqual(v.cmd, 1)
            self.assertTrue(any("gap" in e for e in v.errors))

    def test_reject_invalid_order_and_wrong_state(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            serve("FIX", Path(tmp) / "journal") as (v, addr),
        ):
            with client(addr) as io:
                io[0].sendall(orderfix(1, "D", 1))
                self.assertIsNone(receive(io[1]))
            with client(addr) as io:
                turn(io, lambda: fix("A", 1, [(98, 0), (108, 30)]), 1)
                rejected, _ = turn(io, lambda: orderfix(2, "D", 11, px="100.0001"), 1)
                self.assertEqual(parse_fix(rejected[0])[0][35], "3")
                rejected, _ = turn(io, lambda: orderfix(3, "F", 12, original=999), 1)
                self.assertEqual(parse_fix(rejected[0])[0][35], "3")
                self.assertEqual(
                    v.db.execute("select count(*) from records").fetchone()[0], 0
                )

    def test_ouch_fill_and_full_cancel(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            serve("OUCH", Path(tmp) / "journal") as (v, addr),
        ):
            with client(addr) as io:
                maker = soup(enter(1, "S", 10, 1010000))
                first, _ = turn(io, lambda: maker, 1, True)
                a, _ = unpack(OUCH, first[0][3:])
                self.assertEqual(
                    (len(first[0]), a["Type"], a["UserRefNum"]), (67, "A", 1)
                )
                reports, _ = turn(io, lambda: soup(enter(2, "B", 3, 1010000)), 3)
                fills = [struct.unpack(">cQIIQcQH", m[3:]) for m in reports[1:]]
                self.assertEqual(fills[0][2:6], (2, 3, 1010000, b"R"))
                self.assertEqual(fills[1][2:6], (1, 3, 1010000, b"A"))
                self.assertEqual(fills[0][6], fills[1][6])
                req = soup(
                    binary(OUCH, "X", dict(UserRefNum=1, Quantity=0, AppendageLength=0))
                )
                cancel, _ = turn(io, lambda: req, 1)
                self.assertEqual(unpack(OUCH, cancel[0][3:])[0]["Quantity"], 7)
            with client(addr) as io:
                again, _ = turn(io, lambda: req, 1)
                self.assertEqual(again, cancel)
                reject, _ = turn(io, lambda: soup(enter(3, "B", 2, 101)), 1)
                self.assertEqual(unpack(OUCH, reject[0][3:])[0]["Type"], "J")
            self.assertEqual(v.cmd, 3)
            self.assertFalse(v.consumer.book)

    def test_failed_commit_stops_venue_without_ack(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            serve("OUCH", Path(tmp) / "journal") as (v, addr),
        ):
            with v.db:
                v.db.execute(
                    "CREATE TRIGGER refusal BEFORE INSERT ON records BEGIN SELECT RAISE(ABORT,'storage refusal'); END"
                )
            with client(addr) as io:
                io[0].sendall(soup(enter(1, "B", 1, 1000000)))
                self.assertIsNone(receive(io[1]))
            self.assertTrue(v.failed)
            self.assertEqual(
                v.db.execute("SELECT count(*) FROM records").fetchone()[0], 0
            )
            with client(addr) as io:
                io[0].sendall(soup(enter(2, "B", 1, 1000000)))
                self.assertIsNone(receive(io[1]))

    def test_slow_tcp_reader_and_partial_receives(self):
        # Controlled one-connected-pair flow control check on a fresh loopback listener.
        with socket.socket() as listener:
            listener.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4096)
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            with (
                socket.create_connection(listener.getsockname()) as writer,
                listener.accept()[0] as reader,
            ):
                writer.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, 4096)
                writer.setblocking(False)
                chunk = b"x" * 4096
                sent = 0
                blocked = False
                for _ in range(128):
                    try:
                        sent += writer.send(chunk)
                    except BlockingIOError:
                        blocked = True
                        break
                self.assertTrue(blocked)
                writer.shutdown(socket.SHUT_WR)
                reader.settimeout(3)
                received = 0
                while part := reader.recv(97):
                    received += len(part)
                self.assertEqual(received, sent)


class EvidenceTests(unittest.TestCase):
    def test_published_artifact_integrity(self):
        d = json.loads((ROOT / "public/data/orbit-protocol.json").read_text())
        self.assertEqual(d["raw"]["rows"], 500)
        data = (ROOT / "public/data" / d["raw"]["file"]).read_bytes()
        self.assertEqual(hashlib.sha256(data).hexdigest(), d["raw"]["sha256"])
        for p in d["packets"]:
            n = len(bytes.fromhex(p["hex"]))
            self.assertEqual(sum(f[2] for f in p["fields"]), n)
            self.assertEqual(max(f[1] + f[2] for f in p["fields"]), n)
        for g in d["latency"]:
            self.assertGreaterEqual(
                g["metrics"]["total"]["p99"], g["metrics"]["total"]["p50"]
            )


if __name__ == "__main__":
    unittest.main(verbosity=2)
