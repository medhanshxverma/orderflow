"""Long-only, single-symbol, whole-share, USD-cent limit-order laboratory."""

from dataclasses import asdict, dataclass
import time


class Refused(ValueError):
    pass


@dataclass(frozen=True)
class Ticket:
    symbol: str
    side: str
    quantity: int
    limit_cents: int

    @classmethod
    def parse(cls, raw):
        if not isinstance(raw, dict) or set(raw) != {
            "symbol",
            "side",
            "quantity",
            "limit_cents",
        }:
            raise Refused("Expected symbol, side, quantity and limit_cents.")
        ticket = cls(**raw)
        if not isinstance(ticket.symbol, str) or ticket.side not in ("buy", "sell"):
            raise Refused("Unsupported instrument or side.")
        if any(
            type(v) is not int or v <= 0 for v in (ticket.quantity, ticket.limit_cents)
        ):
            raise Refused("Use positive whole shares and integer USD cents.")
        return ticket


@dataclass(frozen=True)
class Account:
    symbol: str
    buying_power: int
    position: int
    bid: int
    ask: int
    quote_time: float
    gross_cents: int
    reserved_buy: int = 0
    reserved_sell: int = 0


def validate(ticket, account, now=None):
    now = time.time() if now is None else now
    if ticket.symbol != account.symbol or not 0 < account.bid <= account.ask:
        raise Refused("Instrument or quote unavailable.")
    if not 0 <= now - account.quote_time <= 10:
        raise Refused("Quote is stale or from the future.")
    if ticket.quantity > 100 or ticket.quantity * ticket.limit_cents > 100_000:
        raise Refused("Order exceeds 100 shares or $1,000.")
    if (
        ticket.limit_cents * 100 < account.bid * 95
        or ticket.limit_cents * 100 > account.ask * 105
    ):
        raise Refused("Limit price is outside the 5% quote collar.")
    if ticket.side == "buy":
        if ticket.quantity * ticket.limit_cents > account.buying_power:
            raise Refused("Insufficient available buying power.")
        if account.position + account.reserved_buy + ticket.quantity > 150:
            raise Refused("Projected position exceeds 150 shares.")
        if (
            account.gross_cents
            + (account.reserved_buy + ticket.quantity)
            * max(account.ask, ticket.limit_cents)
            > 200_000
        ):
            raise Refused("Projected gross exposure exceeds $2,000.")
    elif ticket.quantity > account.position - account.reserved_sell:
        raise Refused("Unreserved long position is insufficient.")


class FakeBroker:
    """Deterministic persisted adapter; commands copy final state into a locked DB row."""

    mode = "fake"

    def __init__(self, state=None):
        self.state = state or {
            "cash_cents": 100_000,
            "position": 0,
            "orders": {},
            "events": [],
            "halted": False,
        }

    def account(self, now=None):
        working = [
            o
            for o in self.state["orders"].values()
            if o["status"] in ("accepted", "partial")
        ]
        buys = [o for o in working if o["side"] == "buy"]
        reserved = sum(o["remaining"] * o["limit_cents"] for o in buys)
        return Account(
            "SIM",
            self.state["cash_cents"] - reserved,
            self.state["position"],
            995,
            1000,
            time.time() if now is None else now,
            self.state["position"] * 1000,
            sum(o["remaining"] for o in buys),
            sum(o["remaining"] for o in working if o["side"] == "sell"),
        )

    def event(self, order, kind, filled=0, price=0):
        self.state["events"].append(
            {
                "sequence": len(self.state["events"]) + 1,
                "client_id": order["client_id"],
                "status": kind,
                "filled": filled,
                "price_cents": price,
            }
        )

    def submit(self, ticket, client_id, lose_response=False):
        existing = self.state["orders"].get(client_id)
        if existing:
            if any(existing[k] != v for k, v in asdict(ticket).items()):
                raise Refused("Conflicting client ID.")
            return existing
        if self.state["halted"]:
            raise Refused("New orders disabled.")
        if len(self.state["orders"]) >= 250:
            raise Refused("Account experiment capacity reached.")
        validate(ticket, self.account())
        order = dict(
            asdict(ticket),
            client_id=client_id,
            remaining=ticket.quantity,
            status="accepted",
        )
        self.state["orders"][client_id] = order
        self.event(order, "accepted")
        if lose_response:
            raise TimeoutError("Response lost after acceptance.")
        return order

    def advance(self, client_id):
        order = self.lookup(client_id)
        if order["status"] not in ("accepted", "partial"):
            raise Refused("Order is terminal.")
        buy = order["side"] == "buy"
        price = 1000 if buy else 995
        if (buy and order["limit_cents"] < price) or (
            not buy and order["limit_cents"] > price
        ):
            return order
        quantity = min(3, order["remaining"])
        direction = 1 if buy else -1
        self.state["cash_cents"] -= direction * quantity * price
        self.state["position"] += direction * quantity
        order["remaining"] -= quantity
        order["status"] = "partial" if order["remaining"] else "filled"
        self.event(order, order["status"], quantity, price)
        return order

    def cancel(self, client_id):
        order = self.lookup(client_id)
        if order["status"] not in ("accepted", "partial"):
            raise Refused("Order is terminal.")
        order["status"] = "cancelled"
        self.event(order, "cancelled")
        return order

    def lookup(self, client_id):
        if client_id not in self.state["orders"]:
            raise Refused("Unknown client ID.")
        return self.state["orders"][client_id]


def cursor_updates(events, last_sequence):
    """Require ordered, gap-free consumption. Pull authoritative history after a gap."""
    result = []
    for event in events:
        if event["sequence"] <= last_sequence:
            continue
        if event["sequence"] != last_sequence + 1:
            raise Refused("Stream gap; reconcile against authoritative history.")
        result.append(event)
        last_sequence += 1
    return result
