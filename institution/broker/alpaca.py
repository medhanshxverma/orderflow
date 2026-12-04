"""Fixed-host HTTPS transport. No network call happens during import or construction."""

import http.client
import json
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_CEILING, ROUND_FLOOR
from urllib.parse import quote, urlencode
from uuid import UUID
from .core import Account, Refused


class Uncertain(RuntimeError):
    """Network or broker state may be ambiguous. Reconcile by original client ID."""


def cents(value, *, round_up=False):
    number = Decimal(str(value))
    if not number.is_finite() or number < 0:
        raise Refused("Invalid broker money field.")
    return int(
        (number * 100).to_integral_value(
            rounding=ROUND_CEILING if round_up else ROUND_FLOOR
        )
    )


class Alpaca:
    def __init__(self, key, secret, account_id, symbol, *, paper):
        if not all((key, secret, account_id, symbol)):
            raise Refused(
                "Private credentials, expected account ID and instrument are required."
            )
        self.headers = {
            "APCA-API-KEY-ID": key,
            "APCA-API-SECRET-KEY": secret,
            "Content-Type": "application/json",
        }
        self.account_id = account_id
        self.symbol = symbol
        self.host = "paper-api.alpaca.markets" if paper else "api.alpaca.markets"

    def request(self, method, path, payload=None, *, data=False):
        host = "data.alpaca.markets" if data else self.host
        connection = http.client.HTTPSConnection(host, timeout=6)
        try:
            connection.request(
                method,
                path,
                body=json.dumps(payload) if payload else None,
                headers=self.headers,
            )
            response = connection.getresponse()
            raw = response.read(256001)
            if response.status == 404 and method == "GET":
                return None
            if response.status not in (200, 201, 204) or len(raw) > 256000:
                raise Uncertain(f"Broker response {response.status}.")
            return json.loads(raw) if raw else {}
        except (OSError, ValueError, http.client.HTTPException):
            raise Uncertain("Broker response unavailable.") from None
        finally:
            connection.close()

    def identity(self):
        account = self.request("GET", "/v2/account")
        if not isinstance(account, dict) or account.get("id") != self.account_id:
            raise Refused("Unexpected account identity.")
        if (
            account.get("status") != "ACTIVE"
            or account.get("trading_blocked") is not False
            or account.get("account_blocked") is not False
            or account.get("currency") != "USD"
        ):
            raise Refused("Account permissions unavailable.")
        return account

    def account(self):
        account = self.identity()
        asset = self.request("GET", "/v2/assets/" + quote(self.symbol, safe=""))
        if (
            not isinstance(asset, dict)
            or asset.get("symbol") != self.symbol
            or asset.get("class") != "us_equity"
            or asset.get("status") != "active"
            or asset.get("tradable") is not True
        ):
            raise Refused("Instrument is unavailable.")
        if self.request("GET", "/v2/orders?status=open&limit=1") != []:
            raise Refused("This lab requires an account with no other working orders.")
        if self.request("GET", "/v2/clock").get("is_open") is not True:
            raise Refused("Regular session is closed.")
        positions = self.request("GET", "/v2/positions")
        if not isinstance(positions, list) or len(positions) > 1:
            raise Refused("This lab supports a single-instrument account.")
        position = 0
        gross = 0
        if positions:
            p = positions[0]
            if p.get("symbol") != self.symbol or p.get("side") != "long":
                raise Refused("Unsupported portfolio.")
            number = Decimal(p["qty"])
            if (
                not number.is_finite()
                or number < 0
                or number != number.to_integral_value()
            ):
                raise Refused("Unsupported share quantity.")
            position = int(number)
            gross = cents(p["market_value"], round_up=True)
        quote_data = self.request(
            "GET",
            "/v2/stocks/" + quote(self.symbol, safe="") + "/quotes/latest?feed=iex",
            data=True,
        )
        if quote_data.get("symbol") != self.symbol:
            raise Refused("Unexpected quote instrument.")
        tick = quote_data["quote"]
        return Account(
            self.symbol,
            min(cents(account["buying_power"]), cents(account["cash"])),
            position,
            cents(tick["bp"]),
            cents(tick["ap"], round_up=True),
            datetime.fromisoformat(tick["t"].replace("Z", "+00:00")).timestamp(),
            gross,
        )

    def submit(self, ticket, client_id):
        body = {
            "symbol": ticket.symbol,
            "qty": str(ticket.quantity),
            "side": ticket.side,
            "type": "limit",
            "time_in_force": "day",
            "limit_price": f"{ticket.limit_cents // 100}.{ticket.limit_cents % 100:02d}",
            "client_order_id": client_id,
        }
        return self.request("POST", "/v2/orders", body)

    def cancel(self, broker_order_id):
        # Only a validated single broker order UUID can occupy this path.
        return self.request("DELETE", "/v2/orders/" + str(UUID(broker_order_id)))

    def lookup(self, client_id):
        self.identity()
        return self.request(
            "GET",
            "/v2/orders:by_client_order_id?"
            + urlencode({"client_order_id": client_id}),
        )


def check_ack(response, ticket, client_id):
    if not isinstance(response, dict):
        raise Uncertain("Original client ID has no confirmed broker response.")
    try:
        matches = (
            response["client_order_id"] == client_id
            and response["symbol"] == ticket.symbol
            and response["side"] == ticket.side
            and Decimal(response["qty"]) == ticket.quantity
            and Decimal(response["limit_price"]) * 100 == ticket.limit_cents
            and response["type"] == "limit"
            and response["time_in_force"] == "day"
            and isinstance(response["id"], str)
            and bool(response["id"])
            and response["status"]
            in {
                "accepted",
                "new",
                "partially_filled",
                "filled",
                "done_for_day",
                "canceled",
                "expired",
                "replaced",
                "pending_cancel",
                "pending_replace",
                "pending_new",
                "accepted_for_bidding",
                "stopped",
                "rejected",
                "suspended",
                "calculated",
                "held",
            }
        )
    except (KeyError, TypeError, InvalidOperation):
        matches = False
    if not matches:
        raise Uncertain("Broker response fields could not be reconciled.")
    return response["status"]


def receipt(response, ticket, client_id):
    status = check_ack(response, ticket, client_id)
    try:
        broker_id = str(UUID(response["id"]))
        quantity = Decimal(response["filled_qty"])
        if (
            not quantity.is_finite()
            or quantity != quantity.to_integral_value()
            or not 0 <= quantity <= ticket.quantity
        ):
            raise ValueError()
        if (
            status == "filled"
            and quantity != ticket.quantity
            or status == "partially_filled"
            and not 0 < quantity < ticket.quantity
        ):
            raise ValueError()
        average = None
        if quantity:
            price = Decimal(response["filled_avg_price"])
            if (
                not price.is_finite()
                or price <= 0
                or (ticket.side == "buy" and price * 100 > ticket.limit_cents)
                or (ticket.side == "sell" and price * 100 < ticket.limit_cents)
            ):
                raise ValueError()
            average = str(price)
        return {
            "broker_id": broker_id,
            "client_id": client_id,
            "status": status,
            "filled": int(quantity),
            "average_price_usd": average,
        }
    except (TypeError, KeyError, ValueError, InvalidOperation):
        raise Uncertain(
            "Broker execution receipt is incomplete or inconsistent."
        ) from None
