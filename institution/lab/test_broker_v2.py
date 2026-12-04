from decimal import Decimal
import sqlite3
from unittest.mock import Mock, patch
from uuid import uuid4
from django.test import SimpleTestCase

from broker.alpaca import Alpaca, Uncertain, cents, timestamp_ns
from broker.core import Ticket, FakeBroker, Refused
from broker.operator import Journal


class ReceiptReconciliation(SimpleTestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.journal = Journal(self.db, "paper", "fixture")
        self.adapter = Mock()
        self.adapter.account.side_effect = FakeBroker().account
        self.ticket = Ticket("SIM", "buy", 7, 1000)
        self.ref = self.journal.preview(self.adapter, self.ticket)
        self.ack = {
            "id": str(uuid4()),
            "client_order_id": self.ref,
            "qty": "7",
            "side": "buy",
            "symbol": "SIM",
            "limit_price": "10.00",
            "type": "limit",
            "time_in_force": "day",
            "status": "new",
            "filled_qty": "0",
            "filled_avg_price": None,
            "updated_at": "2026-01-05T15:00:00.123456780Z",
        }
        self.adapter.submit.return_value = self.ack
        self.journal.submit(self.adapter, self.ref, self.ref, lambda: True)

    def query(self, updates):
        self.adapter.lookup.return_value = self.ack | updates
        return self.journal.reconcile(self.adapter, self.ref)

    def test_missing_conflicting_or_stale_lookup_quarantines_new_orders(self):
        initial = self.journal.last_receipt(self.ref)
        another = self.journal.preview(self.adapter, self.ticket)
        for bad in (
            {"id": str(uuid4())},
            {"updated_at": "2026-01-05T15:00:00.123456779Z"},
            {"updated_at": None},
            {"symbol": "OTHER"},
            {"qty": True},
            {"filled_qty": "1e20000"},
            {"status": "filled", "filled_qty": "3", "filled_avg_price": "9.99"},
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(Uncertain):
                    self.query(bad)
                self.assertEqual(self.journal.last_receipt(self.ref), initial)
                self.assertEqual(self.journal.status(self.ref)[2], "uncertain")
                with self.assertRaises(Refused):
                    self.journal.submit(self.adapter, another, another, lambda: True)
                self.assertEqual(self.query({}), "new")
        self.assertEqual(self.adapter.submit.call_count, 1)

    def test_identical_time_conflict_and_unchanged_quantity_reprice(self):
        partial = {
            "status": "partially_filled",
            "filled_qty": "3",
            "filled_avg_price": "9.975",
        }
        with self.assertRaises(Uncertain):
            self.query(partial)
        partial["updated_at"] = "2026-01-05T15:00:00.123456781Z"
        self.query(partial)
        with self.assertRaises(Uncertain):
            self.query(
                partial
                | {
                    "filled_avg_price": "9.99",
                    "updated_at": "2026-01-05T15:00:00.123456782Z",
                }
            )
        self.assertEqual(
            self.journal.last_receipt(self.ref)["average_price_usd"], "9.975"
        )

    def test_cancel_response_loss_blocks_new_orders_until_verified_terminal(self):
        self.adapter.lookup.return_value = self.ack
        cancel, _ = self.journal.cancel_preview(self.adapter, self.ref)
        self.adapter.cancel.side_effect = Uncertain("Lost response")
        with self.assertRaises(Uncertain):
            self.journal.cancel_confirm(self.adapter, cancel, cancel, True)
        another = self.journal.preview(self.adapter, self.ticket)
        self.query({"updated_at": "2026-01-05T15:00:00.123456781Z"})
        with self.assertRaises(Refused):
            self.journal.submit(self.adapter, another, another, lambda: True)
        with self.assertRaises(Refused):
            self.journal.cancel_confirm(self.adapter, cancel, cancel, True)
        self.query(
            {
                "status": "filled",
                "filled_qty": "7",
                "filled_avg_price": "9.99",
                "updated_at": "2026-01-05T15:00:01Z",
            }
        )
        self.assertEqual(self.adapter.cancel.call_count, 1)
        self.adapter.submit.return_value = self.ack | {
            "id": str(uuid4()),
            "client_order_id": another,
        }
        self.assertEqual(
            self.journal.submit(self.adapter, another, another, lambda: True), "new"
        )

    def test_timezone_normalization_and_legacy_receipts(self):
        self.assertEqual(
            timestamp_ns("2026-01-05T15:00:00.123456789Z"),
            timestamp_ns("2026-01-05T10:00:00.123456789-05:00"),
        )
        with self.assertRaises(ValueError):
            timestamp_ns("2026-01-05T15:00:00")
        # Existing pre-v2 receipt rows have no update_ns and use decimal strings as published.
        old = self.journal.last_receipt(self.ref)
        old.pop("update_ns")
        old["status"] = "partially_filled"
        old["filled"] = 1
        old["average_price_usd"] = "9.9900"
        import json

        self.db.execute(
            "UPDATE receipts SET content=? WHERE id=?", (json.dumps(old), self.ref)
        )
        self.query(
            {
                "status": "partially_filled",
                "filled_qty": "1",
                "filled_avg_price": "9.99",
            }
        )
        self.assertEqual(
            self.journal.last_receipt(self.ref)["average_price_usd"], "9.99"
        )

    def test_parsing_limits_and_oversize_or_nonfinite_broker_data(self):
        for bad in (True, "NaN", "Infinity", "1e9999", {}, -1):
            with self.assertRaises(Refused):
                cents(bad)
        self.assertEqual(cents(Decimal("1.2345678"), round_up=True), 124)
        operator = Alpaca("fixture", "fixture", "expected", "SIM", paper=True)
        with patch("broker.alpaca.http.client.HTTPSConnection") as tls:
            response = tls.return_value.getresponse.return_value
            response.status = 200
            for data in (b'{"bp":NaN}', b"x" * 256001, b"{"):
                response.read.return_value = data
                with self.assertRaises(Uncertain):
                    operator.request("GET", "/v2/account")
                tls.return_value.close.assert_called()

    def test_repeated_polling_preserves_bounded_audit_for_identical_result(self):
        for _ in range(25):
            self.query({})
        self.assertEqual(
            self.db.execute(
                "SELECT count(*) FROM audit WHERE id=? AND event='new'", (self.ref,)
            ).fetchone()[0],
            1,
        )
