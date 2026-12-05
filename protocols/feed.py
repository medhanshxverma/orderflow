"""Synthetic ITCH payload publication and a local one-message UDP recovery experiment."""

import socket
import struct
from wire import ITCH, binary, unpack


class Publisher:
    def __init__(self):
        self.messages = []
        self.references = {}

    def emit(self, command, frame):
        _, _, _, side, *_ = command
        result = []
        for e in frame["events"]:
            order = int(e["id"])
            kind = e["kind"]
            number = len(self.messages) + 1
            fields = dict(
                Locate=1,
                Tracking=number % 65536,
                Timestamp=34200000000000 + e["seq"] * 1000,
            )
            if kind == "rested":
                # A repriced logical order receives a fresh feed reference when it re-enters the book.
                self.references[order] = number
                tag = "A"
                fields.update(
                    OrderReference=number,
                    Side="BS"[side],
                    Quantity=e["qty"],
                    Symbol="ORBT",
                    Price=e["price"],
                )
            elif kind == "trade":
                tag = "E"
                fields.update(
                    OrderReference=self.references[int(e["other"])],
                    Quantity=e["qty"],
                    Match=e["seq"],
                )
            elif kind in ("cancelled", "replaced"):
                tag = "D"
                fields.update(OrderReference=self.references[order])
            elif kind == "reduced" and e["qty"]:
                tag = "X"
                fields.update(OrderReference=self.references[order], Quantity=e["qty"])
            else:
                continue
            packet = binary(ITCH, tag, fields)
            self.messages.append(packet)
            result.append((number, packet, e))
        return result

    def depth(self, frame):
        return {
            self.references[int(o["id"])]: ("BS"[o["side"]], o["price"], o["shown"])
            for o in frame["book"]
        }


class Consumer:
    def __init__(self):
        self.book = {}
        self.high = 0
        self.gaps = 0
        self.duplicates = 0

    def deliver(self, datagram):
        if len(datagram) < 10:
            raise ValueError("short feed envelope")
        sequence, size = struct.unpack_from(">QH", datagram)
        if not sequence or size != len(datagram) - 10:
            raise ValueError("feed envelope")
        if sequence <= self.high:
            self.duplicates += 1
            return "duplicate"
        if sequence != self.high + 1:
            self.gaps += 1
            return "gap"
        f, _ = unpack(ITCH, datagram[10:])
        key, tag = f["OrderReference"], f["Type"]
        if tag == "A":
            if (
                key in self.book
                or not f["Quantity"]
                or not f["Price"]
                or f["Side"] not in ("B", "S")
            ):
                raise ValueError("bad add")
            self.book[key] = (f["Side"], f["Price"], f["Quantity"])
        else:
            if key not in self.book:
                raise ValueError("missing reference")
            side, price, left = self.book[key]
            qty = left if tag == "D" else f["Quantity"]
            if not 0 < qty <= left:
                raise ValueError("decrement")
            if left == qty:
                del self.book[key]
            else:
                self.book[key] = (side, price, left - qty)
        self.high = sequence
        return "applied"


def datagram(seq, payload):
    return struct.pack(">QH", seq, len(payload)) + payload


def udp_recovery(messages, expected):
    """Harness intentionally omits #2, duplicates #1, then reorders #4/#3; replay uses a bounded local archive."""
    with (
        socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sender,
        socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as receiver,
    ):
        receiver.bind(("127.0.0.1", 0))
        receiver.settimeout(2)
        sender.bind(("127.0.0.1", 0))
        c = Consumer()
        log = []

        def send(n, mode):
            sender.sendto(datagram(n, messages[n - 1]), receiver.getsockname())
            raw, _ = receiver.recvfrom(2048)
            outcome = c.deliver(raw)
            log.append(dict(sequence=n, outcome=outcome, mode=mode, high=c.high))

        for n in [1, 1, 4, 3]:
            send(n, "delivery")
        for n in range(c.high + 1, len(messages) + 1):
            send(n, "retransmit")
        assert c.book == expected
        return dict(
            events=log,
            duplicates=c.duplicates,
            gaps=c.gaps,
            high=c.high,
            depthMatched=True,
        )
