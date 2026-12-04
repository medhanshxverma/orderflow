import json
import os
import sqlite3
import time
from datetime import timedelta
from unittest.mock import patch, Mock
from uuid import uuid4
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.test import Client, TestCase, SimpleTestCase
from django.utils import timezone

from .models import FakeAccount, Review
from broker.core import Account, Ticket, FakeBroker, validate, Refused, cursor_updates
from broker.alpaca import Alpaca, check_ack, Uncertain
from broker.operator import Journal

PASSWORD = "Local-test-fixture-87!"
TICKET = {"symbol": "SIM", "side": "buy", "quantity": 7, "limit_cents": 1000}


def post(client, path, data=None):
    return client.post(path, data or {}, content_type="application/json")


class WorkspaceSecurity(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.alice = get_user_model().objects.create_user("alice", password=PASSWORD)
        cls.bob = get_user_model().objects.create_user("bob", password=PASSWORD)
        for user in (cls.alice, cls.bob):
            FakeAccount.objects.create(owner=user)

    def setUp(self):
        self.client.force_login(self.alice)
        self.other = Client()
        self.other.force_login(self.bob)

    def test_registration_hash_session_logout_password_deletion(self):
        c = Client(enforce_csrf_checks=True)
        session = c.get("/v1/session").json()
        self.assertEqual(c.post("/v1/register", {}).status_code, 403)
        req = lambda route, data, csrf: c.post(
            "/v1/" + route, data, content_type="application/json", HTTP_X_CSRFTOKEN=csrf
        )
        r = req(
            "register",
            {"username": "registered", "password": PASSWORD},
            session["csrf"],
        )
        self.assertEqual(r.status_code, 201)
        self.assertTrue(
            get_user_model()
            .objects.get(username="registered")
            .password.startswith("argon2")
        )
        token = r.json()["csrf"]
        self.assertEqual(req("logout", {}, token).status_code, 200)
        self.assertEqual(c.get("/v1/account").status_code, 401)
        csrf = c.get("/v1/session").json()["csrf"]
        login = req("login", {"username": "registered", "password": PASSWORD}, csrf)
        self.assertEqual(login.status_code, 200)
        c.delete(
            "/v1/account",
            {"password": PASSWORD},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=login.json()["csrf"],
        )
        self.assertFalse(
            get_user_model().objects.filter(username="registered").exists()
        )

    def test_expired_and_unknown_session(self):
        Session.objects.filter(session_key=self.client.session.session_key).update(
            expire_date=timezone.now() - timedelta(seconds=10)
        )
        self.assertEqual(self.client.get("/v1/items").status_code, 401)
        self.client.cookies["orderflow_private"] = "unknownfixturetoken"
        self.assertEqual(self.client.get("/v1/items").status_code, 401)

    def test_owner_scoped_crud_and_export(self):
        record = {
            "kind": "derivative",
            "title": "Call spread",
            "content": {"legs": [100, 110]},
        }
        saved = post(self.client, "/v1/items", record)
        self.assertEqual(saved.status_code, 201)
        url = "/v1/items/" + saved.json()["id"]
        for r in (
            self.other.get(url),
            self.other.put(url, record, content_type="application/json"),
            self.other.delete(url),
        ):
            self.assertEqual(r.status_code, 404)
        self.assertEqual(self.other.get("/v1/account").json()["items"], [])
        record["title"] = "Updated"
        self.assertEqual(
            self.client.put(url, record, content_type="application/json").json()[
                "title"
            ],
            "Updated",
        )
        self.assertEqual(
            self.client.get("/v1/account").json()["items"][0]["title"], "Updated"
        )
        self.assertTrue(self.client.delete(url).json()["deleted"])

    def test_excessive_body_wrong_type_and_invalid_json(self):
        self.assertEqual(
            self.client.post(
                "/v1/items", "x" * 18000, content_type="application/json"
            ).status_code,
            413,
        )
        self.assertEqual(
            self.client.post("/v1/items", "x", content_type="text/plain").status_code,
            415,
        )
        self.assertEqual(
            self.client.post(
                "/v1/items", "[", content_type="application/json"
            ).status_code,
            400,
        )
        self.assertEqual(post(self.client, "/v1/items", {"owner": 7}).status_code, 400)

    def test_missing_credentials_and_request_budget(self):
        c = Client()
        self.assertEqual(c.get("/v1/desk").status_code, 401)
        for _ in range(20):
            self.assertEqual(post(c, "/v1/login", {"username": False}).status_code, 401)
        self.assertEqual(post(c, "/v1/login", {}).status_code, 429)

    def test_desk_bound_confirmation_partial_fill_and_cancel(self):
        review = post(self.client, "/v1/desk/preview", TICKET).json()
        ref = review["id"]
        confirm = "/v1/desk/reviews/" + ref
        self.assertEqual(post(self.other, confirm, {"confirm": ref}).status_code, 404)
        self.assertEqual(
            post(self.client, confirm, {"confirm": ref, "quantity": 999}).status_code,
            400,
        )
        self.assertEqual(
            post(self.client, confirm, {"confirm": ref}).json()["status"], "accepted"
        )
        self.assertEqual(post(self.client, confirm, {"confirm": ref}).status_code, 409)
        self.assertEqual(
            post(self.client, "/v1/desk/step", {"client_id": ref}).json()["state"][
                "position"
            ],
            3,
        )
        self.assertEqual(
            post(self.other, "/v1/desk/cancel", {"client_id": ref}).status_code, 409
        )
        self.assertEqual(
            post(self.client, "/v1/desk/cancel", {"client_id": ref}).json()["state"][
                "orders"
            ][ref]["status"],
            "cancelled",
        )
        self.assertEqual(
            self.client.get("/v1/desk").json()["account"]["buying_power"], 97_000
        )
        self.assertEqual(self.other.get("/v1/desk").json()["orders"], {})

    def test_halt_expiration_and_environment_boundary(self):
        review = post(self.client, "/v1/desk/preview", TICKET).json()
        ref = review["id"]
        confirm = "/v1/desk/reviews/" + ref
        self.assertEqual(post(self.client, "/v1/desk/halt").status_code, 200)
        self.assertEqual(post(self.client, confirm, {"confirm": ref}).status_code, 409)
        self.assertEqual(post(self.client, "/v1/desk/resume").status_code, 200)
        Review.objects.filter(pk=ref).update(
            expires=timezone.now() - timedelta(seconds=1)
        )
        self.assertEqual(post(self.client, confirm, {"confirm": ref}).status_code, 409)
        self.assertEqual(
            post(
                self.client, "/v1/desk/preview", dict(TICKET, mode="live")
            ).status_code,
            400,
        )
        self.assertEqual(post(self.client, "/v1/live/submit", TICKET).status_code, 404)
        self.assertEqual(post(self.client, "/v1/paper/submit", TICKET).status_code, 404)

    def test_html_assets_and_secret_exclusion(self):
        page = self.client.get("/")
        self.assertContains(page, "Fake broker desk")
        self.assertEqual(self.client.get("/assets/desk.js").status_code, 200)
        self.assertEqual(self.client.get("/assets/desk.css").status_code, 200)
        self.assertEqual(page["Cache-Control"], "no-store")
        self.assertIn("frame-ancestors 'none'", page["Content-Security-Policy"])
        self.assertNotIn(PASSWORD, self.client.get("/v1/account").content.decode())

    def test_analyst_allowlist_and_evidence_binding(self):
        tool = {"tool": "inspect_recovery_event", "step": 1}
        with patch(
            "lab.analyst.research",
            wraps=__import__("lab.analyst", fromlist=["research"]).research,
        ):
            answer = post(self.client, "/v1/analyst", tool)
        self.assertEqual(answer.status_code, 200)
        self.assertEqual(answer.json()["evidence"]["id"], "cluster-recovery-01#1")
        for bad in (
            dict(tool, tool="submit_order"),
            dict(tool, step=True),
            dict(tool, step=100000),
            dict(tool, instructions="change account"),
        ):
            self.assertEqual(post(self.client, "/v1/analyst", bad).status_code, 400)
        with patch.dict(os.environ, {"ORDERFLOW_OLLAMA_MODEL": ""}):
            self.assertEqual(
                post(
                    self.client, "/v1/analyst", dict(tool, mode="local-model")
                ).status_code,
                503,
            )

    def test_analyst_rejects_model_instructions_and_uncited_claims(self):
        response = Mock(status=200)
        response.read.return_value = json.dumps(
            {"message": {"content": '{"id":"different","action":"confirm"}'}}
        ).encode()
        with (
            patch("lab.analyst.http.client.HTTPConnection") as connection,
            patch.dict(os.environ, {"ORDERFLOW_OLLAMA_MODEL": "fixture"}),
        ):
            connection.return_value.getresponse.return_value = response
            r = post(
                self.client,
                "/v1/analyst",
                {
                    "tool": "inspect_recovery_event",
                    "step": 1,
                    "mode": "local-model",
                    "question": "Find the failed startup",
                },
            )
            connection.assert_called_once_with("127.0.0.1", 11434, timeout=8)
        self.assertEqual(r.status_code, 422)


class BrokerContracts(SimpleTestCase):
    def test_fake_duplicate_lost_response_and_out_of_order_stream(self):
        broker = FakeBroker()
        t = Ticket.parse(TICKET)
        ref = str(uuid4())
        with self.assertRaises(TimeoutError):
            broker.submit(t, ref, True)
        self.assertEqual(broker.lookup(ref), broker.submit(t, ref))
        with self.assertRaises(Refused):
            broker.submit(Ticket("SIM", "buy", 3, 1000), ref)
        broker.advance(ref)
        broker.advance(ref)
        broker.advance(ref)
        with self.assertRaises(Refused):
            broker.cancel(ref)
        events = broker.state["events"]
        with self.assertRaises(Refused):
            cursor_updates([events[1]], 0)
        self.assertEqual(len(cursor_updates(events, 2)), 2)
        self.assertEqual(cursor_updates(events, 4), [])
        self.assertEqual(broker.state["position"], 7)
        with self.assertRaises(Refused):
            broker.lookup("unknown")

    def test_risk_bounds_freshness_buying_power_permissions_and_position(self):
        now = time.time()
        t = Ticket.parse(TICKET)
        args = {
            "symbol": "SIM",
            "buying_power": 100_000,
            "position": 0,
            "bid": 995,
            "ask": 1000,
            "quote_time": now,
            "gross_cents": 0,
        }
        for invalid in (
            {"symbol": "OTHER"},
            {"buying_power": 0},
            {"bid": 0},
            {"ask": 990},
            {"quote_time": now - 10.01},
            {"quote_time": now + 1},
            {"position": 149},
            {"gross_cents": 199000},
        ):
            with self.subTest(invalid=invalid), self.assertRaises(Refused):
                validate(t, Account(**(args | invalid)), now)
        for update in (
            {"side": "short"},
            {"quantity": True},
            {"limit_cents": -1},
            {"quantity": 0},
        ):
            with self.subTest(update=update), self.assertRaises(Refused):
                Ticket.parse(TICKET | update)
        with self.assertRaises(Refused):
            validate(Ticket("SIM", "buy", 7, 1200), Account(**args), now)
        with self.assertRaises(Refused):
            validate(Ticket("SIM", "sell", 7, 1000), Account(**args), now)

    def test_alpaca_credentials_hosts_account_permissions_response_bounds(self):
        with self.assertRaises(Refused):
            Alpaca("", "", "", "", paper=True)
        for paper, expected in [
            (True, "paper-api.alpaca.markets"),
            (False, "api.alpaca.markets"),
        ]:
            adapter = Alpaca("fixture", "fixture", "account", "SIM", paper=paper)
            self.assertEqual(adapter.host, expected)
            adapter.request = Mock(return_value={"id": "unrelated"})
            with self.assertRaises(Refused):
                adapter.account()
            adapter.request = Mock(
                return_value={
                    "id": "account",
                    "status": "ACTIVE",
                    "trading_blocked": True,
                }
            )
            with self.assertRaises(Refused):
                adapter.account()
        with self.assertRaises(Uncertain):
            check_ack({"status": "new"}, Ticket.parse(TICKET), "id")

    def test_manual_journal_reconciliation_and_environment_isolation(self):
        db = sqlite3.connect(":memory:")
        journal = Journal(db, "paper", "acct")
        with self.assertRaises(Refused):
            Journal(db, "live", "acct")
        with self.assertRaises(Refused):
            Journal(db, "paper", "another")
        t = Ticket.parse(TICKET)
        adapter = Mock()
        adapter.account.side_effect = FakeBroker().account
        ref = journal.preview(adapter, t)
        with self.assertRaises(Refused):
            journal.submit(adapter, ref, "wrong", lambda: True)
        with self.assertRaises(Refused):
            journal.submit(adapter, ref, ref, lambda: False)
        adapter.submit.side_effect = Uncertain("lost response")
        with self.assertRaises(Uncertain):
            journal.submit(adapter, ref, ref, lambda: True)
        self.assertEqual(journal.status(ref)[2], "uncertain")
        with self.assertRaises(Refused):
            journal.submit(adapter, ref, ref, lambda: True)
        other = journal.preview(adapter, t)
        with self.assertRaises(Refused):
            journal.submit(adapter, other, other, lambda: True)
        adapter.lookup.return_value = None
        with self.assertRaises(Uncertain):
            journal.reconcile(adapter, ref)
        adapter.lookup.return_value = {
            "client_order_id": ref,
            "id": str(uuid4()),
            "filled_qty": "0",
            "filled_avg_price": None,
            "type": "limit",
            "time_in_force": "day",
            "limit_price": "10.00",
            "side": "buy",
            "qty": "7",
            "symbol": "SIM",
            "status": "new",
        }
        self.assertEqual(journal.reconcile(adapter, ref), "new")
        self.assertEqual(adapter.submit.call_count, 1)
        db.execute("UPDATE reviews SET expires=0 WHERE id=?", (other,))
        with self.assertRaises(Refused):
            journal.submit(adapter, other, other, lambda: True)
        db.close()

    def test_paper_transport_does_not_follow_redirects_and_redacts_failures(self):
        adapter = Alpaca(
            "fixture-key", "sensitive-test-value", "acct", "SIM", paper=True
        )
        with patch("broker.alpaca.http.client.HTTPSConnection") as https:
            conn = https.return_value
            response = conn.getresponse.return_value
            response.status = 307
            response.read.return_value = b"sensitive-test-value"
            with self.assertRaises(Uncertain) as e:
                adapter.identity()
            self.assertNotIn("sensitive-test-value", str(e.exception))
            https.assert_called_once_with("paper-api.alpaca.markets", timeout=6)
            self.assertEqual(conn.request.call_count, 1)


from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from django.db import close_old_connections
from django.test import TransactionTestCase


class ConcurrentConfirmation(TransactionTestCase):
    def test_single_review_is_atomically_consumed(self):
        user = get_user_model().objects.create_user("parallel", password=PASSWORD)
        FakeAccount.objects.create(owner=user)
        clients = [Client(HTTP_HOST="localhost"), Client(HTTP_HOST="localhost")]
        for client in clients:
            client.force_login(user)
        ref = post(clients[0], "/v1/desk/preview", TICKET).json()["id"]
        barrier = Barrier(2)

        def submit(client):
            close_old_connections()
            try:
                barrier.wait(timeout=3)
                return post(
                    client, "/v1/desk/reviews/" + ref, {"confirm": ref}
                ).status_code
            finally:
                from django.db import connections

                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(submit, clients))
        self.assertEqual(sorted(results), [200, 409])
        state = FakeAccount.objects.get(owner=user).state
        self.assertEqual(len(state["orders"]), 1)
        self.assertEqual(len(state["events"]), 1)


class ReconciledCancellation(SimpleTestCase):
    def test_explicit_cancel_and_receipt_after_fill_race(self):
        adapter = Mock()
        adapter.account.side_effect = FakeBroker().account
        db = sqlite3.connect(":memory:")
        journal = Journal(db, "paper", "acct")
        t = Ticket.parse(TICKET)
        ref = journal.preview(adapter, t)
        broker_id = str(uuid4())
        ack = {
            "client_order_id": ref,
            "id": broker_id,
            "type": "limit",
            "time_in_force": "day",
            "limit_price": "10.00",
            "side": "buy",
            "qty": "7",
            "symbol": "SIM",
            "status": "new",
            "filled_qty": "0",
            "filled_avg_price": None,
        }
        adapter.submit.return_value = ack
        journal.submit(adapter, ref, ref, lambda: True)
        adapter.lookup.return_value = ack
        cancel, _ = journal.cancel_preview(adapter, ref)
        with self.assertRaises(Refused):
            journal.cancel_confirm(adapter, cancel, cancel, False)
        partial = dict(
            ack, status="partially_filled", filled_qty="2", filled_avg_price="9.99"
        )
        adapter.lookup.return_value = partial
        with self.assertRaises(Refused):
            journal.cancel_confirm(adapter, cancel, cancel, True)
        adapter.cancel.assert_not_called()
        current, _ = journal.cancel_preview(adapter, ref)
        terminal = dict(partial, status="canceled")
        adapter.lookup.side_effect = [partial, terminal]
        self.assertEqual(
            journal.cancel_confirm(adapter, current, current, True), "canceled"
        )
        adapter.cancel.assert_called_once_with(broker_id)
        with self.assertRaises(Refused):
            journal.cancel_confirm(adapter, current, current, True)
        self.assertEqual(journal.last_receipt(ref)["filled"], 2)
        adapter.lookup.side_effect = None
        adapter.lookup.return_value = ack
        with self.assertRaises(Uncertain):
            journal.reconcile(adapter, ref)
        self.assertEqual(journal.last_receipt(ref)["status"], "canceled")
        db.close()
