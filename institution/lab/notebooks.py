"""Import user-selected guest evidence as inert JSON in the authenticated owner's workspace."""

import math
from datetime import datetime
from uuid import UUID
from django.db import transaction
from django.db.models import Func, TextField, IntegerField, Sum
from django.db.models.functions import Cast
from django.http import JsonResponse
from .models import WorkspaceItem
from .views import User, endpoint, error, item_dict

MAX_OWNER_BYTES = 8_000_000
TEXT = {
    "title": 150,
    "kind": 100,
    "question": 8000,
    "notes": 8000,
    "assumptions": 8000,
    "limitations": 8000,
    "reproduce": 8000,
    "created": 40,
}
OPTIONAL_KEYS = {
    "checkpoint",
    "eventIds",
    "session",
    "branch",
    "bookmarked",
    "summary",
    "created",
    "kind",
    "question",
    "assumptions",
    "limitations",
    "reproduce",
}


def valid(record):
    required = {"version", "edition", "id", "title", "notes", "source", "configuration"}
    if not required <= record.keys() or set(record) - required - OPTIONAL_KEYS:
        return False
    if (
        type(record["version"]) != int
        or record["version"] != 1
        or record["edition"] != "v0.3.0"
        or record["source"] != "synthetic"
    ):
        return False
    if not isinstance(record["id"], str) or str(UUID(record["id"])) != record["id"]:
        return False
    for k, limit in TEXT.items():
        if k in record and (not isinstance(record[k], str) or len(record[k]) > limit):
            return False
    if not record["title"].strip() or not isinstance(record["configuration"], dict):
        return False
    if (
        "created" in record
        and datetime.fromisoformat(record["created"].replace("Z", "+00:00")).tzinfo
        is None
    ):
        return False
    if "bookmarked" in record and type(record["bookmarked"]) != bool:
        return False
    for key in ("session", "branch"):
        if record.get(key) is not None and (
            not isinstance(record[key], str) or len(record[key]) > 256
        ):
            return False
    if not isinstance(record.get("summary", {}), dict):
        return False
    events = record.get("eventIds", [])
    if (
        not isinstance(events, list)
        or len(events) > 100000
        or not all(isinstance(e, str) and len(e) <= 256 for e in events)
    ):
        return False
    cp = record.get("checkpoint")
    if cp is not None and (
        not isinstance(cp, dict)
        or cp.get("version") != 1
        or not isinstance(cp.get("state"), dict)
        or not isinstance(cp.get("digest"), str)
    ):
        return False
    pending = [(record, 0)]
    n = 0
    while pending:
        value, level = pending.pop()
        n += 1
        if level > 45 or n > 250000:
            return False
        if isinstance(value, dict):
            if any(
                len(k) > 256 or "\x00" in k or len(k.encode("utf-8")) > 1024
                for k in value
            ):
                return False
            pending.extend((v, level + 1) for v in value.values())
        elif isinstance(value, list):
            pending.extend((v, level + 1) for v in value)
        elif isinstance(value, float) and not math.isfinite(value):
            return False
        elif isinstance(value, int) and value.bit_length() > 127:
            return False
        elif isinstance(value, str):
            if "\x00" in value:
                return False
            value.encode("utf-8")
    return True


@endpoint(["POST"])
def import_notebook(request, record):
    if not valid(record):
        return error("Invalid Orbit guest notebook bundle.")
    with transaction.atomic():
        User.objects.select_for_update().get(pk=request.user.pk)
        owned = WorkspaceItem.objects.filter(owner=request.user)
        prior = owned.filter(
            kind="research",
            content__origin="orbit-guest-v1",
            content__record__id=record["id"],
        ).first()
        if prior:
            if prior.content["record"] != record:
                return error(
                    "A different revision of this guest entry already exists.", 409
                )
            return JsonResponse(item_dict(prior))
        if owned.count() >= 100:
            return error("Private workspace import budget reached.", 409)
        item = owned.create(
            owner=request.user,
            kind="research",
            title=record["title"][:120],
            content={"origin": "orbit-guest-v1", "record": record},
        )
        usage = owned.aggregate(
            n=Sum(
                Func(
                    Cast("content", TextField()),
                    function="octet_length",
                    output_field=IntegerField(),
                )
            )
        )["n"]
        if usage > MAX_OWNER_BYTES:
            transaction.set_rollback(True)
            return error("Private workspace import budget reached.", 409)
        return JsonResponse(item_dict(item), status=201)
