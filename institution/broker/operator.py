"""Private per-order operator workflow with durable intent before HTTP submission."""

import argparse
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import time
from dataclasses import asdict
from decimal import Decimal
from uuid import uuid4
from .alpaca import Alpaca, receipt, Uncertain
from .core import Ticket, validate, Refused


TERMINAL = frozenset({"filled", "canceled", "rejected", "expired", "replaced"})


def compatible_receipt(previous, latest):
    if (
        previous["broker_id"] != latest["broker_id"]
        or previous["filled"] > latest["filled"]
    ):
        return False
    old_time, new_time = previous.get("update_ns"), latest.get("update_ns")
    if old_time is not None and (new_time is None or new_time < old_time):
        return False
    avg = lambda r: (
        Decimal(r["average_price_usd"]) if r["average_price_usd"] is not None else None
    )
    same_quantity = previous["filled"] == latest["filled"]
    if same_quantity and avg(previous) != avg(latest):
        return False
    same_fields = same_quantity and previous["status"] == latest["status"]
    if previous["status"] in TERMINAL or (
        old_time is not None and new_time == old_time
    ):
        return same_fields
    return True


class Journal:
    def __init__(self, db, mode, account):
        self.db = db
        self.mode = mode
        self.identity = hashlib.sha256(account.encode()).hexdigest()
        db.executescript("""
        CREATE TABLE IF NOT EXISTS scope(mode TEXT PRIMARY KEY, identity TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reviews(id TEXT PRIMARY KEY,ticket TEXT NOT NULL,expires REAL NOT NULL,state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, content TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS cancel_reviews(id TEXT PRIMARY KEY,client TEXT NOT NULL,review TEXT NOT NULL,expires REAL NOT NULL,used INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY,id TEXT,event TEXT NOT NULL,at REAL NOT NULL);
        """)
        with db:
            if not db.execute("SELECT 1 FROM scope").fetchone():
                db.execute("INSERT INTO scope VALUES (?,?)", (mode, self.identity))
            if db.execute("SELECT * FROM scope").fetchall() != [(mode, self.identity)]:
                raise Refused("Journal is bound to a different account or environment.")

    def audit(self, client_id, event):
        self.db.execute(
            "INSERT INTO audit(id,event,at) VALUES (?,?,?)",
            (client_id, event, time.time()),
        )

    def preview(self, adapter, ticket):
        validate(ticket, adapter.account())
        ref = str(uuid4())
        with self.db:
            self.db.execute(
                "INSERT INTO reviews VALUES (?,?,?,'review')",
                (ref, json.dumps(asdict(ticket), sort_keys=True), time.time() + 45),
            )
            self.audit(ref, "reviewed")
        return ref

    def status(self, ref):
        row = self.db.execute(
            "SELECT ticket,expires,state FROM reviews WHERE id=?", (ref,)
        ).fetchone()
        if row is None:
            raise Refused("Unknown review.")
        return Ticket.parse(json.loads(row[0])), row[1], row[2]

    def submit(self, adapter, ref, confirmation, enabled):
        ticket, expires, state = self.status(ref)
        if (
            confirmation != ref
            or state != "review"
            or not enabled()
            or time.time() >= expires
        ):
            raise Refused("Confirmation expired, consumed, disabled or mismatched.")
        if self.db.execute(
            "SELECT 1 FROM reviews WHERE state='uncertain' LIMIT 1"
        ).fetchone():
            raise Refused("Reconcile outstanding submission first.")
        if self.db.execute(
            "SELECT 1 FROM cancel_reviews c JOIN reviews r ON r.id=c.client WHERE c.used=1 AND r.state NOT IN ('filled','canceled','rejected','expired','replaced') LIMIT 1"
        ).fetchone():
            raise Refused("Reconcile outstanding cancellation first.")
        validate(ticket, adapter.account())
        with self.db:
            if not enabled() or time.time() >= expires:
                raise Refused("Review expired or disabled during revalidation.")
            if (
                self.db.execute(
                    "UPDATE reviews SET state='uncertain' WHERE id=? AND state='review'",
                    (ref,),
                ).rowcount
                != 1
            ):
                raise Refused("Review already consumed.")
            self.audit(ref, "submission intent committed")
        response = adapter.submit(ticket, ref)
        return self.resolve(ref, ticket, response)

    def resolve(self, ref, ticket, response):
        latest = receipt(response, ticket, ref)
        state = latest["status"]
        with self.db:
            last = self.db.execute(
                "SELECT content FROM receipts WHERE id=?", (ref,)
            ).fetchone()
            if last:
                previous = json.loads(last[0])
                if not compatible_receipt(previous, latest):
                    raise Uncertain("Conflicting or stale broker execution receipt.")
                if previous == latest and self.status(ref)[2] == state:
                    return state
            self.db.execute(
                "INSERT OR REPLACE INTO receipts VALUES(?,?)",
                (ref, json.dumps(latest, sort_keys=True)),
            )
            self.db.execute("UPDATE reviews SET state=? WHERE id=?", (state, ref))
            self.audit(ref, state)
        return state

    def reconcile(self, adapter, ref):
        ticket, _, state = self.status(ref)
        if state == "review":
            raise Refused("Review has not been submitted.")
        try:
            return self.resolve(ref, ticket, adapter.lookup(ref))
        except (Uncertain, Refused, OSError):
            self.quarantine(ref)
            raise

    def quarantine(self, ref):
        # Retain the last confirmed receipt while requiring a fresh authoritative lookup.
        with self.db:
            changed = self.db.execute(
                "UPDATE reviews SET state='uncertain' WHERE id=? AND state!='uncertain'",
                (ref,),
            )
            if changed.rowcount:
                self.audit(ref, "reconciliation required")

    def last_receipt(self, ref):
        row = self.db.execute(
            "SELECT content FROM receipts WHERE id=?", (ref,)
        ).fetchone()
        if not row:
            raise Refused("No reconciled execution receipt.")
        return json.loads(row[0])

    def cancel_preview(self, adapter, ref):
        self.reconcile(adapter, ref)
        current = self.last_receipt(ref)
        if current["status"] not in {"new", "accepted", "partially_filled"}:
            raise Refused("Order lacks a cancellable reconciled state.")
        if self.db.execute(
            "SELECT 1 FROM cancel_reviews WHERE client=? AND used=1", (ref,)
        ).fetchone():
            raise Refused(
                "Cancellation intent already committed; reconcile original order."
            )
        review_id = str(uuid4())
        with self.db:
            self.db.execute(
                "INSERT INTO cancel_reviews VALUES(?,?,?,?,0)",
                (review_id, ref, json.dumps(current, sort_keys=True), time.time() + 45),
            )
            self.audit(ref, "cancellation reviewed")
        return review_id, current

    def cancel_confirm(self, adapter, review_id, typed, authorized):
        row = self.db.execute(
            "SELECT client,review,expires,used FROM cancel_reviews WHERE id=?",
            (review_id,),
        ).fetchone()
        if (
            not row
            or typed != review_id
            or not authorized
            or row[3]
            or time.time() >= row[2]
        ):
            raise Refused(
                "Cancellation review expired, used, unauthorized or mismatched."
            )
        ref, review, expires, _ = row
        self.reconcile(adapter, ref)
        current = self.last_receipt(ref)
        if current != json.loads(review) or time.time() >= expires:
            raise Refused("Order changed; review the new receipt.")
        with self.db:
            if self.db.execute(
                "SELECT 1 FROM cancel_reviews WHERE client=? AND used=1", (ref,)
            ).fetchone():
                raise Refused("Cancellation intent already committed.")
            self.db.execute("UPDATE cancel_reviews SET used=1 WHERE id=?", (review_id,))
            self.audit(ref, "cancellation intent committed")
        try:
            adapter.cancel(current["broker_id"])
        except (Uncertain, OSError):
            self.quarantine(ref)
            raise
        # A 204 only accepts the request. A new lookup reports the actual state.
        return self.reconcile(adapter, ref)


def run(mode):
    prefix = "ORDERFLOW_" + mode.upper() + "_"
    parser = argparse.ArgumentParser(
        description=mode + " private operator, whole-share equity limits"
    )
    subs = parser.add_subparsers(dest="action", required=True)
    preview = subs.add_parser("preview")
    preview.add_argument("side", choices=["buy", "sell"])
    preview.add_argument("quantity", type=int)
    preview.add_argument("limit_cents", type=int)
    for command in (
        "confirm",
        "reconcile",
        "receipt",
        "preview-cancel",
        "confirm-cancel",
    ):
        subs.add_parser(command).add_argument("ref")
    subs.add_parser("halt")
    args = parser.parse_args()
    os.umask(0o077)
    root_value = os.environ.get(prefix + "DIR")
    if not root_value:
        raise Refused("Dedicated private directory must be configured.")
    root = Path(root_value).resolve()
    repo = Path(__file__).resolve().parents[2]
    if root == repo or repo in root.parents:
        raise Refused("Private storage must be outside the repository.")
    root.mkdir(parents=True, exist_ok=True, mode=0o700)
    if root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077:
        raise Refused("Private directory must be operator-owned with mode 0700.")
    halt = root / "HALTED"
    if args.action == "halt":
        halt.touch(mode=0o600)
        print("New orders disabled.")
        return
    symbol = os.environ.get(prefix + "SYMBOL", "")
    account = os.environ.get(prefix + "ACCOUNT", "")
    if os.environ.get(prefix + "AUTHORIZED") != "yes":
        raise Refused("Owner authorization required.")
    adapter = Alpaca(
        os.environ.get(prefix + "KEY", ""),
        os.environ.get(prefix + "SECRET", ""),
        account,
        symbol,
        paper=mode == "paper",
    )

    def enabled():
        return os.environ.get(prefix + "ENABLE") == "yes" and not halt.exists()

    with (
        (root / "operator.lock").open("a") as lock,
        sqlite3.connect(root / "orders.sqlite") as db,
    ):
        fcntl.flock(lock, fcntl.LOCK_EX)
        journal = Journal(db, mode, account)
        if args.action == "preview":
            if not enabled():
                raise Refused("New orders disabled.")
            ticket = Ticket.parse(
                {
                    "symbol": symbol,
                    "side": args.side,
                    "quantity": args.quantity,
                    "limit_cents": args.limit_cents,
                }
            )
            print(
                mode.upper(), asdict(ticket), "Review", journal.preview(adapter, ticket)
            )
        elif args.action == "confirm":
            if not sys.stdin.isatty():
                raise Refused("Interactive confirmation required.")
            print(
                mode.upper(),
                "Account ends",
                account[-4:],
                asdict(journal.status(args.ref)[0]),
            )
            entered = getpass.getpass(
                "Enter the exact review ID to authorize this order: "
            )
            print(journal.submit(adapter, args.ref, entered, enabled))
        elif args.action == "receipt":
            print(json.dumps(journal.last_receipt(args.ref), indent=2))
        elif args.action == "preview-cancel":
            if os.environ.get(prefix + "CANCEL_AUTHORIZED") != "yes":
                raise Refused("Separate cancellation authorization required.")
            review, current = journal.cancel_preview(adapter, args.ref)
            print(mode.upper(), "Cancel review", review, json.dumps(current))
        elif args.action == "confirm-cancel":
            if not sys.stdin.isatty():
                raise Refused("Interactive cancellation confirmation required.")
            row = db.execute(
                "SELECT review FROM cancel_reviews WHERE id=?", (args.ref,)
            ).fetchone()
            if not row:
                raise Refused("Unknown cancellation review.")
            print(
                mode.upper(),
                "Account ends",
                account[-4:],
                "Review cancellation",
                row[0],
            )
            typed = getpass.getpass("Enter the exact cancellation review ID: ")
            print(
                journal.cancel_confirm(
                    adapter,
                    args.ref,
                    typed,
                    os.environ.get(prefix + "CANCEL_AUTHORIZED") == "yes",
                )
            )
        else:
            print(journal.reconcile(adapter, args.ref))
