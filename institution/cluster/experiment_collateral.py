"""Reconcile two account-bound local gateways across matching and gateway crashes."""

import argparse
import json
from pathlib import Path
import tempfile
from lab import Network, initialize, SYMBOLS
from collateral import state


def study(executable):
    with tempfile.TemporaryDirectory() as temp:
        path = str(Path(temp) / "accounts.db")
        initialize(path, risk=True)
        net = Network(path, executable)
        try:
            for symbol in SYMBOLS:
                _, reply = net.promote(symbol)
                assert reply.get("ready")
            return inspect(net)
        finally:
            net.close()


def inspect(net):
    checks = []
    events = []

    def check(test, ok):
        if not ok:
            raise AssertionError(test)
        checks.append(test)

    def record(description):
        accounts = {
            actor: {symbol: state(net.db, actor, symbol) for symbol in SYMBOLS}
            for actor in ("cash-desk", "inventory-desk")
        }
        accounts_flat = [item for row in accounts.values() for item in row.values()]
        check(
            "nonnegative available collateral at frame " + str(len(events) + 1),
            all(
                min(a["available_cash"], a["available_shares"]) >= 0
                for a in accounts_flat
            ),
        )
        check(
            "cash and inventory conserved at frame " + str(len(events) + 1),
            sum(accounts[actor]["ALPHA"]["cash"] for actor in accounts) == 1_000_000
            and sum(a["shares"] for a in accounts_flat) == 10,
        )
        events.append(
            {"step": len(events) + 1, "detail": description, "accounts": accounts}
        )

    def limit(cid, oid, side, price, qty):
        return [cid, 0, oid, side, price, qty, 0, 0]

    net.restart_gateway("cash-desk")
    record("Two simulated accounts open with $100 total cash and ten ALPHA shares.")
    bid = limit(1, 101, 0, 90_000, 6)
    check(
        "six-share working buy rests",
        net.deliver("ALPHA", bid)["outcome"]["result"] == "ok",
    )
    check(
        "cross-symbol double-spend rejected",
        net.deliver("BETA", limit(1, 301, 0, 90_000, 6)).get("error")
        == "insufficient unreserved cash",
    )
    record(
        "A six-share ALPHA bid reserves $54. A BETA order that would double-spend the cash is declined."
    )
    net.restart_gateway("inventory-desk")
    check(
        "actor cannot reconcile another's receipt",
        net.deliver("ALPHA", bid).get("error") == "client ID conflict",
    )
    check(
        "actor cannot cancel another's order",
        net.deliver("ALPHA", [2, 2, 101, 0, 0, 0, 0, 0]).get("error")
        == "order unavailable to this account",
    )
    fill = limit(2, 202, 1, 90_000, 5)
    check(
        "worker crashed after trade commit",
        net.deliver("ALPHA", fill, "after_commit").get("error") == "ambiguous response",
    )
    net.promote("ALPHA")
    net.restart_gateway("inventory-desk")
    recovered = net.deliver("ALPHA", fill)
    check(
        "worker reconciles original partial-fill outcome",
        recovered.get("reconciled")
        and sum(
            e["qty"] for e in recovered["outcome"]["events"] if e["kind"] == "trade"
        )
        == 5,
    )
    record(
        "After a shard crash, retry retrieves one five-share execution. Cash and stock transfer once."
    )
    ask = limit(3, 203, 1, 100_000, 3)
    check(
        "inventory collateral reserved",
        net.deliver("ALPHA", ask)["outcome"]["result"] == "ok",
    )
    check(
        "uncovered sale declined",
        net.deliver("ALPHA", limit(4, 204, 1, 100_000, 3)).get("error")
        == "insufficient unreserved shares",
    )
    record(
        "A resting ask reserves three remaining shares. Another three-share sale exceeds free inventory."
    )
    net.restart_gateway("cash-desk")
    cancel = [4, 2, 101, 0, 0, 0, 0, 0]
    check(
        "gateway crashes after cancellation",
        net.deliver("ALPHA", cancel, "gateway_loss").get("error")
        == "ambiguous response",
    )
    net.restart_gateway("cash-desk")
    check(
        "cancel retry deduplicated",
        net.deliver("ALPHA", cancel).get("reconciled") is True,
    )
    record(
        "Gateway recovery retrieves the original cancellation. The last $9 reserve is released."
    )
    b = limit(1, 305, 0, 100_000, 5)
    check(
        "BETA aborted reservation has unknown client outcome",
        net.deliver("BETA", b, "before_commit").get("error") == "ambiguous response",
    )
    check(
        "uncommitted order did not reserve cash",
        state(net.db, "cash-desk", "BETA")["reserved_cash"] == 0,
    )
    net.promote("BETA")
    net.restart_gateway("cash-desk")
    check("retry commits fresh reservation", net.deliver("BETA", b).get("seq") == 1)
    check(
        "duplicate BETA order did not reserve twice",
        net.deliver("BETA", b).get("reconciled")
        and state(net.db, "cash-desk", "BETA")["reserved_cash"] == 500_000,
    )
    record(
        "After a BETA crash before commit, the retry reserves $50 once; the cash desk has $5 available."
    )
    return {
        "id": "cluster-collateral-01",
        "price_scale": 10000,
        "synthetic": True,
        "events": events,
        "checks": checks,
        "limits": "Trusted in-process coordinator assigns the account to each local gateway. Fully collateralized limit GTCs and owned cancels only. One shared SQLite database covers both shards.",
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--engine", required=True, type=Path)
    p.add_argument("--output", required=True, type=Path)
    a = p.parse_args()
    report = study(a.engine.resolve())
    a.output.write_text(json.dumps(report, indent=2) + "\n")
    print(
        len(report["checks"]),
        "checks across",
        len(report["events"]),
        "collateral frames",
    )
