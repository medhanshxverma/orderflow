"""Simulated collateral journal. All mutating operations join the shard's SQLite transaction."""

import json


class Declined(ValueError):
    pass


def initialize(db, symbols):
    db.executescript("""
    CREATE TABLE wallets(actor TEXT PRIMARY KEY,cash INTEGER NOT NULL CHECK(cash>=0));
    CREATE TABLE holdings(actor TEXT,symbol TEXT,shares INTEGER NOT NULL CHECK(shares>=0), PRIMARY KEY(actor,symbol));
    CREATE TABLE owners(symbol TEXT,id INTEGER,actor TEXT,side INTEGER,price INTEGER,remaining INTEGER NOT NULL CHECK(remaining>=0),PRIMARY KEY(symbol,id));
    CREATE TABLE cmd_owners(symbol TEXT,client INTEGER,actor TEXT NOT NULL,PRIMARY KEY(symbol,client));
    """)
    db.executemany(
        "INSERT INTO wallets VALUES(?,?)",
        [("cash-desk", 1_000_000), ("inventory-desk", 0)],
    )
    for symbol in symbols:
        db.executemany(
            "INSERT INTO holdings VALUES(?,?,?)",
            [
                (a, symbol, 10 if a == "inventory-desk" and symbol == "ALPHA" else 0)
                for a in ("cash-desk", "inventory-desk")
            ],
        )


def state(db, actor, symbol):
    cash = db.execute("SELECT cash FROM wallets WHERE actor=?", (actor,)).fetchone()
    if not cash:
        raise Declined("unknown account")
    shares = db.execute(
        "SELECT shares FROM holdings WHERE actor=? AND symbol=?", (actor, symbol)
    ).fetchone()[0]
    reserved = db.execute(
        "SELECT COALESCE(SUM(price*remaining),0) FROM owners WHERE actor=? AND side=0",
        (actor,),
    ).fetchone()[0]
    shares_reserved = db.execute(
        "SELECT COALESCE(SUM(remaining),0) FROM owners WHERE actor=? AND symbol=? AND side=1",
        (actor, symbol),
    ).fetchone()[0]
    return {
        "cash": cash[0],
        "reserved_cash": reserved,
        "available_cash": cash[0] - reserved,
        "shares": shares,
        "available_shares": shares - shares_reserved,
    }


def screen(db, actor, symbol, fields):
    _, op, order_id, side, price, quantity, tif, peak = fields
    account = state(db, actor, symbol)
    if op == 2:
        if db.execute(
            "SELECT actor FROM owners WHERE symbol=? AND id=? AND remaining>0",
            (symbol, order_id),
        ).fetchone() != (actor,):
            raise Declined("order unavailable to this account")
        return
    if (
        op != 0
        or tif != 0
        or peak != 0
        or quantity not in range(1, 101)
        or price not in range(100, 1_000_001, 100)
    ):
        raise Declined(
            "collateral lab accepts bounded whole-share limits and owned cancellations"
        )
    if side == 0 and quantity * price > account["available_cash"]:
        raise Declined("insufficient unreserved cash")
    if side == 1 and quantity > account["available_shares"]:
        raise Declined("insufficient unreserved shares")
    comparison = "<=" if side == 0 else ">="
    own_crossing = db.execute(
        "SELECT 1 FROM owners WHERE actor=? AND symbol=? AND side=? AND remaining>0 AND price "
        + comparison
        + " ? LIMIT 1",
        (actor, symbol, 1 - side, price),
    ).fetchone()
    if own_crossing:
        raise Declined("order crosses own liquidity")


def settle(db, actor, symbol, fields, outcome):
    cid, op, order_id, side, price, _, _, _ = fields
    db.execute("INSERT INTO cmd_owners VALUES(?,?,?)", (symbol, cid, actor))
    if outcome["result"] != "ok":
        return
    if op == 0:
        db.execute(
            "INSERT INTO owners VALUES(?,?,?,?,?,0)",
            (symbol, order_id, actor, side, price),
        )
    for event in outcome["events"]:
        if event["kind"] != "trade":
            continue
        quantity = event["qty"]
        value = event["price"] * quantity
        maker = db.execute(
            "SELECT actor FROM owners WHERE symbol=? AND id=?",
            (symbol, int(event["other"])),
        ).fetchone()[0]
        buyer, seller = (actor, maker) if side == 0 else (maker, actor)
        for owner, sign in ((buyer, 1), (seller, -1)):
            db.execute(
                "UPDATE wallets SET cash=cash-? WHERE actor=?", (sign * value, owner)
            )
            db.execute(
                "UPDATE holdings SET shares=shares+? WHERE actor=? AND symbol=?",
                (sign * quantity, owner, symbol),
            )
    # Derive every remaining reservation from native output, including partial fills.
    db.execute("UPDATE owners SET remaining=0 WHERE symbol=?", (symbol,))
    db.executemany(
        "UPDATE owners SET remaining=? WHERE symbol=? AND id=?",
        [(o["remaining"], symbol, int(o["id"])) for o in outcome["book"]],
    )
    for owner in (actor,):
        current = state(db, owner, symbol)
        if min(current["available_cash"], current["available_shares"]) < 0:
            raise RuntimeError("Collateral invariant violated.")


def verify(db):
    """Derive expected settlement and reservations independently of the materialized tables."""
    cash = {"cash-desk": 1_000_000, "inventory-desk": 0}
    symbols = [s for (s,) in db.execute("SELECT symbol FROM head ORDER BY symbol")]
    positions = {
        (owner, symbol): int(owner == "inventory-desk" and symbol == "ALPHA") * 10
        for owner in cash
        for symbol in symbols
    }
    expected = {}
    rows = db.execute("""
        SELECT l.symbol,l.command,l.outcome,c.actor FROM log l
        LEFT JOIN cmd_owners c ON c.symbol=l.symbol AND c.client=l.client
        ORDER BY l.symbol,l.seq""")
    final_books = {}
    for symbol, command, encoded, actor in rows:
        if actor not in cash:
            raise ValueError("Collateral journal ownership missing.")
        fields = json.loads(command)
        out = json.loads(encoded)
        if out["result"] != "ok":
            continue
        _, op, oid, side, price, _, _, _ = fields
        if op == 0:
            expected[symbol, oid] = (actor, side, price)
        elif op == 2 and expected.get((symbol, oid), (None,))[0] != actor:
            raise ValueError("Cancellation ownership differs from journal.")
        for event in out["events"]:
            if event["kind"] != "trade":
                continue
            contra = expected[symbol, int(event["other"])][0]
            buyer, seller = (actor, contra) if side == 0 else (contra, actor)
            quantity = event["qty"]
            value = quantity * event["price"]
            cash[buyer] -= value
            cash[seller] += value
            positions[(buyer, symbol)] += quantity
            positions[(seller, symbol)] -= quantity
        final_books[symbol] = out["book"]
    open_qty = {
        (s, int(o["id"])): o["remaining"]
        for s, book in final_books.items()
        for o in book
    }
    expected_rows = {
        key: (*info, open_qty.get(key, 0)) for key, info in expected.items()
    }
    actual_rows = {
        (symbol, oid): (actor, side, price, remaining)
        for symbol, oid, actor, side, price, remaining in db.execute(
            "SELECT * FROM owners"
        )
    }
    actual_positions = {
        (actor, symbol): amount
        for actor, symbol, amount in db.execute(
            "SELECT actor,symbol,shares FROM holdings"
        )
    }
    if (
        actual_rows != expected_rows
        or dict(db.execute("SELECT actor,cash FROM wallets")) != cash
        or actual_positions != positions
    ):
        raise ValueError("Collateral tables disagree with journal-derived settlement.")
