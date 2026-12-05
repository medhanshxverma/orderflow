from uuid import uuid4
from django.test import Client, TestCase
from django.contrib.auth import get_user_model
from .models import WorkspaceItem
from .tests import post


class GuestImport(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.a = get_user_model().objects.create_user("note-one")
        cls.b = get_user_model().objects.create_user("note-two")

    def setUp(self):
        self.client.force_login(self.a)
        self.path = "/v1/items/import-notebook"
        self.record = dict(
            id=str(uuid4()),
            version=1,
            edition="v0.3.0",
            source="synthetic",
            title="A" * 150,
            notes="My note",
            configuration={"seed": 8},
            summary={"queue": 4},
            eventIds=["run:branch:1"],
            checkpoint={"version": 1, "digest": "fixture", "state": {"tick": 7}},
        )

    def test_owner_isolation_and_retry(self):
        res = post(self.client, self.path, self.record)
        self.assertEqual(res.status_code, 201)
        item = res.json()
        self.assertEqual(item["content"]["record"], self.record)
        self.assertEqual(
            post(self.client, self.path, self.record).json()["id"], item["id"]
        )
        self.assertEqual(
            post(
                self.client, self.path, {**self.record, "notes": "edited"}
            ).status_code,
            409,
        )
        other = Client()
        other.force_login(self.b)
        url = "/v1/items/" + item["id"]
        self.assertEqual(other.get(url).status_code, 404)
        self.assertEqual(other.delete(url).status_code, 404)
        self.assertEqual(other.get("/v1/items").json()["items"], [])
        self.assertNotEqual(
            post(other, self.path, self.record).json()["id"], item["id"]
        )
        self.assertEqual(WorkspaceItem.objects.filter(owner=self.a).count(), 1)

    def test_auth_csrf_and_size(self):
        self.assertEqual(post(Client(), self.path, self.record).status_code, 401)
        secure = Client(enforce_csrf_checks=True)
        secure.force_login(self.a)
        self.assertEqual(post(secure, self.path, self.record).status_code, 403)
        self.assertEqual(
            post(
                self.client,
                self.path,
                {**self.record, "configuration": {"n": "x" * 3800000}},
            ).status_code,
            413,
        )
        self.assertEqual(
            post(self.client, "/v1/items", {"x": "x" * 17000}).status_code, 413
        )

    def test_storage_quota_rolls_back_insert(self):
        from unittest.mock import patch

        with patch("lab.notebooks.MAX_OWNER_BYTES", 100):
            self.assertEqual(post(self.client, self.path, self.record).status_code, 409)
        self.assertFalse(WorkspaceItem.objects.exists())

    def test_validates_full_record(self):
        for changed in [
            {"source": "historical"},
            {"owner": self.b.pk},
            {"notes": "x" * 8001},
            {"version": True},
            {"configuration": []},
            {"checkpoint": {"version": 1}},
            {"configuration": {"value": "\x00"}},
        ]:
            with self.subTest(fields=list(changed)):
                self.assertEqual(
                    post(
                        self.client, self.path, {**self.record, **changed}
                    ).status_code,
                    400,
                )
        big = {
            **self.record,
            "checkpoint": {
                "version": 1,
                "digest": "f",
                "state": {"value": "t" * 50000},
            },
        }
        self.assertEqual(
            post(self.client, self.path, big).json()["content"]["record"], big
        )
