"""Crash a private operator against an independent, durable synthetic venue. No network."""

import argparse
import json
import multiprocessing as mp
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from broker.alpaca import Uncertain
from broker.core import Account, Ticket, Refused
from broker.operator import Journal
import time


class Venue:
    def __init__(self, path, crash=None):
        self.path = path
        self.crash = crash
        with sqlite3.connect(path) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,receipt TEXT NOT NULL)"
            )

    def account(self):
        return Account("SIM", 100000, 0, 995, 1000, time.time(), 0)

    def submit(self, ticket, ref):
        if self.crash == "before_venue_commit":
            os._exit(41)
        record = {
            "id": str(uuid4()),
            "client_order_id": ref,
            "qty": str(ticket.quantity),
            "limit_price": "10.00",
            "side": "buy",
            "symbol": "SIM",
            "type": "limit",
            "time_in_force": "day",
            "status": "new",
            "filled_qty": "0",
            "filled_avg_price": None,
        }
        with sqlite3.connect(self.path) as db:
            db.execute("INSERT INTO orders VALUES (?,?)", (ref, json.dumps(record)))
        if self.crash == "after_venue_commit":
            os._exit(42)
        return record

    def lookup(self, ref):
        with sqlite3.connect(self.path) as db:
            row = db.execute("SELECT receipt FROM orders WHERE id=?", (ref,)).fetchone()
            return json.loads(row[0]) if row else None


def interrupted(path, venue, ref, phase):
    with sqlite3.connect(path) as db:
        Journal(db, "fake", "fixture").submit(
            Venue(venue, phase), ref, ref, lambda: True
        )


def experiment(phase):
    with tempfile.TemporaryDirectory() as root:
        path = str(Path(root) / "operator.db")
        venue_path = str(Path(root) / "venue.db")
        venue = Venue(venue_path)
        with sqlite3.connect(path) as db:
            j = Journal(db, "fake", "fixture")
            ref = j.preview(venue, Ticket("SIM", "buy", 7, 1000))
            other = j.preview(venue, Ticket("SIM", "buy", 1, 1000))
        p = mp.get_context("spawn").Process(
            target=interrupted, args=(path, venue_path, ref, phase)
        )
        p.start()
        p.join(5)
        if p.is_alive():
            p.terminate()
            p.join()
            raise RuntimeError("Crash fixture hung.")
        expected = 41 if phase == "before_venue_commit" else 42
        assert p.exitcode == expected
        with sqlite3.connect(path) as db:
            j = Journal(db, "fake", "fixture")
            assert j.status(ref)[2] == "uncertain"
            try:
                j.submit(venue, other, other, lambda: True)
            except Refused:
                pass
            else:
                raise AssertionError("Unsafe new submission")
            try:
                j.reconcile(venue, ref)
            except Uncertain:
                assert phase == "before_venue_commit"
            after = j.status(ref)[2]
            assert after == ("uncertain" if phase == "before_venue_commit" else "new")
            if after == "new":
                j.reconcile(venue, ref)
                assert (
                    db.execute(
                        "SELECT count(*) FROM audit WHERE id=? AND event='new'", (ref,)
                    ).fetchone()[0]
                    == 1
                )
            with sqlite3.connect(venue_path) as db_venue:
                count = db_venue.execute("SELECT count(*) FROM orders").fetchone()[0]
            assert count == (0 if phase == "before_venue_commit" else 1)
        return {
            "fault": phase,
            "exit_code": p.exitcode,
            "post_restart_order_state": "uncertain",
            "fresh_submission_blocked": True,
            "state_after_lookup": after,
            "durable_venue_orders": count,
            "automatic_resubmissions": 0,
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    results = [experiment(p) for p in ("before_venue_commit", "after_venue_commit")]
    args.output.write_text(
        json.dumps(
            {
                "id": "operator-durable-intent-v2",
                "environment": "Separate local SQLite files and spawned operator; no remote broker calls.",
                "observations": results,
            },
            indent=2,
        )
        + "\n"
    )
    print("Two real process exits reconciled against the durable fake venue.")
