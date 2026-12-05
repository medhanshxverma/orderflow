"""Isolate one of two loopback TCP instrument links while preserving the existing collateral authority."""

import json
import socket
import struct
import sys
import tempfile
from contextlib import ExitStack
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "institution/cluster"))
from lab import Network, initialize
from collateral import state


class Link:
    def __init__(self, stack, network, symbol):
        self.network, self.symbol = network, symbol
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen(1)
            self.client = stack.enter_context(
                socket.create_connection(listener.getsockname(), timeout=2)
            )
            self.peer = stack.enter_context(listener.accept()[0])
        self.stream = stack.enter_context(self.peer.makefile("rb"))
        self.reader = stack.enter_context(self.client.makefile("rb"))

    def call(self, row, lost_reply=False):
        self.client.sendall(struct.pack(">8q", *row))
        payload = self.stream.read(64)
        if len(payload) != 64:
            raise ConnectionError("instrument link unavailable")
        forwarded = list(struct.unpack(">8q", payload))
        outcome = self.network.deliver(self.symbol, forwarded)
        if lost_reply:
            self.peer.shutdown(socket.SHUT_RDWR)
            assert not self.reader.read(1)
            return None
        encoded = json.dumps(outcome, separators=(",", ":")).encode("ascii")
        self.peer.sendall(len(encoded).to_bytes(4, "big") + encoded)
        return json.loads(self.reader.read(int.from_bytes(self.reader.read(4), "big")))


def run():
    with tempfile.TemporaryDirectory() as td, ExitStack() as stack:
        path = str(Path(td) / "source.db")
        initialize(path, risk=True)
        net = Network(path, ROOT / "build/orderflow")
        stack.callback(net.close)
        for symbol in ("ALPHA", "BETA"):
            assert net.promote(symbol)[1].get("ready")
        net.restart_gateway("cash-desk")
        alpha = Link(stack, net, "ALPHA")
        beta = Link(stack, net, "BETA")
        frames = []

        def snapshot(event):
            heads = dict(net.db.execute("SELECT symbol,seq FROM head ORDER BY symbol"))
            account = state(net.db, "cash-desk", "ALPHA")
            assert account["available_cash"] >= 0
            frames.append(
                dict(
                    event=event,
                    heads=heads,
                    cash=account["cash"],
                    available=account["available_cash"],
                )
            )

        snapshot("Both instrument links connected")
        row = [1, 0, 101, 0, 90000, 6, 0, 0]
        assert alpha.call(row, lost_reply=True) is None
        snapshot("ALPHA committed; its TCP link closed before the receipt")
        assert (
            beta.call([1, 0, 301, 0, 90000, 6, 0, 0]).get("error")
            == "insufficient unreserved cash"
        )
        snapshot("BETA rejected six shares against the existing ALPHA reservation")
        assert beta.call([2, 0, 302, 0, 90000, 4, 0, 0])["outcome"]["result"] == "ok"
        snapshot(
            "Reachable BETA admitted four shares while ALPHA remained disconnected"
        )
        restored = Link(stack, net, "ALPHA")
        net.restart_gateway("cash-desk")
        retry = restored.call(row)
        assert retry.get("reconciled") and retry["seq"] == 1
        snapshot(
            "Reconnected ALPHA returned the original receipt after gateway restart"
        )
        assert restored.call([2, 2, 101, 0, 0, 0, 0, 0])["outcome"]["result"] == "ok"
        assert beta.call([3, 2, 302, 0, 0, 0, 0, 0])["outcome"]["result"] == "ok"
        snapshot("Both cancels released the original cash reservations")
        assert frames[-1]["available"] == frames[0]["available"] == 1000000
        return dict(
            unit="cash in integer ten-thousandths",
            transport="two TCP loopback connections, fixed 64-byte test requests, one receiver per instrument",
            scope="same-host instrument-route isolation, shared SQLite collateral authority",
            frames=frames,
        )


if __name__ == "__main__":
    d = run()
    (ROOT / "protocols/partition-results.json").write_text(
        json.dumps(d, indent=2) + "\n"
    )
    print(len(d["frames"]), "verified route states")
