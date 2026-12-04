import subprocess
from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.utils import timezone
from . import jobs
from .models import FakeAccount, ResearchJob


class ResearchExecution(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.a = get_user_model().objects.create_user("researcher")
        cls.b = get_user_model().objects.create_user("reader")
        for user in (cls.a, cls.b):
            FakeAccount.objects.create(owner=user)

    def setUp(self):
        self.client.force_login(self.a)
        self.other = Client()
        self.other.force_login(self.b)
        self.parameters = {
            "request_key": str(uuid4()),
            "scenario": "price-sweep",
            "levels": 4,
            "lot": 5,
        }

    def post(self, client, data):
        return client.post("/v1/jobs", data, content_type="application/json")

    def test_owner_scoped_queue_results_and_idempotent_submission(self):
        self.assertEqual(Client().get("/v1/jobs").status_code, 401)
        created = self.post(self.client, self.parameters)
        self.assertEqual(created.status_code, 202)
        pk = created.json()["id"]
        url = "/v1/jobs/" + pk
        self.assertEqual(self.post(self.client, self.parameters).json()["id"], pk)
        self.assertEqual(
            self.post(self.client, self.parameters | {"lot": 8}).status_code, 409
        )
        self.assertEqual(self.other.get(url).status_code, 404)
        self.assertEqual(self.other.delete(url).status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 409)
        self.assertEqual(self.other.get("/v1/jobs").json()["jobs"], [])
        self.assertTrue(jobs.execute_one())
        answer = self.client.get(url).json()
        self.assertEqual(answer["state"], "completed")
        self.assertEqual([f["qty"] for f in answer["result"]["fills"]], [5, 5, 5, 3])
        self.assertEqual(answer["result"]["resting_shares"], 2)
        self.assertEqual(self.other.get("/v1/account").json()["jobs"], [])
        self.assertEqual(self.client.get("/v1/account").json()["jobs"][0]["id"], pk)
        self.assertNotEqual(self.post(self.other, self.parameters).json()["id"], pk)
        self.assertEqual(self.client.delete(url).status_code, 200)

    def test_closed_parameter_schema_and_quota(self):
        for update in (
            {"levels": True},
            {"levels": 25},
            {"lot": 0},
            {"scenario": "other"},
            {"program": "anything"},
            {"request_key": 23},
        ):
            self.assertEqual(
                self.post(self.client, self.parameters | update).status_code, 400
            )
        for i in range(4):
            self.assertEqual(
                self.post(
                    self.client, self.parameters | {"request_key": str(uuid4())}
                ).status_code,
                202,
            )
        self.assertEqual(self.post(self.client, self.parameters).status_code, 429)
        with patch.object(jobs, "GLOBAL_ACTIVE", 4):
            self.assertEqual(self.post(self.other, self.parameters).status_code, 429)
        self.assertEqual(ResearchJob.objects.count(), 4)

    def test_all_native_scenarios_and_quantity_conservation(self):
        for s in jobs.SCENARIOS:
            r = jobs.native_experiment({"scenario": s, "levels": 24, "lot": 50})
            if s == "cancel-pressure":
                self.assertEqual(
                    (r["cancelled_orders"], r["resting_shares"]), (12, 600)
                )
            else:
                self.assertEqual(r["executed_shares"] + r["resting_shares"], 1200)
                self.assertEqual(
                    [f["other"] for f in r["fills"]], [str(i) for i in range(1, 25)]
                )
                self.assertEqual(
                    len(set(f["price"] for f in r["fills"])),
                    24 if s == "price-sweep" else 1,
                )

    def test_worker_timeout_is_durable_and_redacted(self):
        self.post(self.client, self.parameters)
        with patch(
            "lab.jobs.subprocess.run",
            side_effect=subprocess.TimeoutExpired("private/path", 5),
        ):
            self.assertTrue(jobs.execute_one())
        result = ResearchJob.objects.get()
        self.assertEqual(result.state, "failed")
        self.assertNotIn("path", result.error)
        self.assertIsNone(result.result)
        self.assertFalse(jobs.execute_one())

    def test_expired_lease_fences_worker_and_bounds_recovery(self):
        self.post(self.client, self.parameters)
        now = timezone.now()
        first = jobs.claim(now)
        self.assertIsNotNone(first)
        self.assertIsNone(jobs.claim(now))
        second = jobs.claim(now + timedelta(seconds=31))
        self.assertNotEqual(first.token, second.token)
        self.assertFalse(jobs.finish(first, result={"incorrect": True}))
        self.assertEqual(second.attempts, 2)
        self.assertIsNone(jobs.claim(now + timedelta(seconds=62)))
        self.assertEqual(ResearchJob.objects.get().state, "failed")
        self.assertFalse(jobs.finish(second, result={}))
