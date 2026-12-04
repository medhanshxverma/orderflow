"""Run against an unpacked OrderFlow release or the current checkout."""

import argparse
import json
import multiprocessing as mp
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


def lost_sender(channel):
    channel.send(([1, 0, 1, 0, 999900, 5, 0, 0], None, None, "abandoned-call"))
    os._exit(30)


def probe(checkout, engine):
    sys.path.insert(0, str(checkout / "institution/cluster"))
    from lab import Network, initialize

    with TemporaryDirectory() as temp:
        path = str(Path(temp) / "exchange.db")
        initialize(path)
        network = Network(path, engine)
        try:
            channel, ready = network.promote("ALPHA")
            if not ready.get("ready"):
                raise RuntimeError(ready)
            lost = mp.get_context("spawn").Process(
                target=lost_sender, args=(channel[0],)
            )
            lost.start()
            lost.join(5)
            if lost.exitcode != 30:
                raise RuntimeError("Injected gateway did not exit.")
            network.restart_gateway()
            reply = network.deliver("ALPHA", [2, 0, 2, 0, 999900, 5, 0, 0])
            return {
                "previous_id": 1,
                "requested_id": 2,
                "received_order_id": int(reply["outcome"]["events"][0]["id"]),
                "received_sequence": reply["seq"],
                "sender_exit_code": lost.exitcode,
            }
        finally:
            network.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--checkout", required=True, type=Path)
    parser.add_argument("--engine", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(probe(args.checkout.resolve(), args.engine.resolve())))
