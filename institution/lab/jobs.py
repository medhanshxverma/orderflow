"""Bounded native research jobs. Admission and execution have separate transactions."""

from datetime import timedelta
import json
from pathlib import Path
import subprocess
from uuid import UUID, uuid4

from django.db import connection, transaction
from django.http import JsonResponse
from django.utils import timezone

from .models import ResearchJob
from .views import endpoint, error

ENGINE = Path(__file__).resolve().parents[2] / "build/orderflow"
SCENARIOS = ("price-sweep", "fifo-fill", "cancel-pressure")
PER_USER_ACTIVE = 4
PER_USER_HISTORY = 32
GLOBAL_ACTIVE = 64
MAX_ATTEMPTS = 2
LEASE_SECONDS = 30
TIMEOUT_SECONDS = 5


def parse(payload):
    if set(payload) != {"request_key", "scenario", "levels", "lot"}:
        raise ValueError()
    if not isinstance(payload["request_key"], str):
        raise ValueError()
    key = UUID(payload["request_key"])
    levels = payload["levels"]
    lot = payload["lot"]
    scenario = payload["scenario"]
    if (
        key.version != 4
        or scenario not in SCENARIOS
        or type(levels) is not int
        or not 1 <= levels <= 24
        or type(lot) is not int
        or not 1 <= lot <= 50
    ):
        raise ValueError()
    return key, dict(scenario=scenario, levels=levels, lot=lot)


def describe(job, include_output=True):
    item = {
        "id": str(job.id),
        "request_key": str(job.request_key),
        "parameters": job.parameters,
        "state": job.state,
        "created": job.created.isoformat(),
        "finished": job.finished.isoformat() if job.finished else None,
        "attempts": job.attempts,
        "error": job.error,
    }
    if include_output:
        item["result"] = job.result
    return item


@endpoint(["GET", "POST"])
def jobs(request, payload):
    owned = ResearchJob.objects.filter(owner=request.user)
    if request.method == "GET":
        return JsonResponse(
            {"jobs": [describe(j, False) for j in owned.order_by("-created")]}
        )
    key, parameters = parse(payload)
    with transaction.atomic():
        # One named PostgreSQL transaction lock serializes quota checks across all accounts.
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_xact_lock(%s,%s)", [7301, 1])
        existing = owned.filter(request_key=key).first()
        if existing:
            if existing.parameters != parameters:
                return error("Request key already used for different parameters.", 409)
            return JsonResponse(describe(existing))
        active = ResearchJob.objects.filter(state__in=("queued", "running"))
        if (
            owned.count() >= PER_USER_HISTORY
            or active.filter(owner=request.user).count() >= PER_USER_ACTIVE
            or active.count() >= GLOBAL_ACTIVE
        ):
            return error("Job capacity reached. Completed jobs can be deleted.", 429)
        job = ResearchJob.objects.create(
            owner=request.user, request_key=key, parameters=parameters
        )
    return JsonResponse(describe(job), status=202)


@endpoint(["GET", "DELETE"])
def job_detail(request, payload, pk):
    with transaction.atomic():
        job = (
            ResearchJob.objects.select_for_update()
            .filter(owner=request.user, pk=pk)
            .first()
        )
        if job is None:
            return error("Job unavailable.", 404)
        if request.method == "DELETE":
            if job.state not in ("completed", "failed"):
                return error("Active jobs cannot be deleted individually.", 409)
            job.delete()
            return JsonResponse({"deleted": True})
        return JsonResponse(describe(job))


def claim(now=None):
    """Fence expired workers before admitting queued jobs in creation order."""
    from django.db.models import Q

    now = now or timezone.now()
    with transaction.atomic():
        ResearchJob.objects.filter(
            state="running", lease_until__lte=now, attempts__gte=MAX_ATTEMPTS
        ).update(
            state="failed",
            error="Worker lease expired twice.",
            finished=now,
            token=None,
            lease_until=None,
        )
        eligible = Q(state="queued") | Q(
            state="running", lease_until__lte=now, attempts__lt=MAX_ATTEMPTS
        )
        job = (
            ResearchJob.objects.select_for_update(skip_locked=True)
            .filter(eligible)
            .order_by("created", "id")
            .first()
        )
        if not job:
            return None
        job.state = "running"
        job.attempts += 1
        job.token = uuid4()
        job.lease_until = now + timedelta(seconds=LEASE_SECONDS)
        job.save(update_fields=["state", "attempts", "token", "lease_until"])
        return job


def native_experiment(parameters):
    # Validate a second time at the worker boundary, even for data read from the database.
    _, p = parse({"request_key": str(uuid4()), **parameters})
    levels, lot, scenario = p["levels"], p["lot"], p["scenario"]
    commands = []
    for i in range(levels):
        price = 1_000_000 + (100 * i if scenario == "price-sweep" else 0)
        commands.append([i + 1, 0, i + 1, 1, price, lot, 0, 0])
    if scenario == "cancel-pressure":
        for oid in range(1, levels + 1, 2):
            commands.append([len(commands) + 1, 2, oid, 1, 0, 0, 0, 0])
    else:
        commands.append(
            [levels + 1, 1, levels + 1, 0, 0, levels * lot - lot // 2, 0, 0]
        )
    stream = "".join(" ".join(map(str, c)) + "\n" for c in commands)
    run = subprocess.run(
        [str(ENGINE)],
        input=stream,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
        timeout=TIMEOUT_SECONDS,
        env={"LC_ALL": "C"},
    )
    frames = [json.loads(line) for line in run.stdout.splitlines()]
    if len(frames) != len(commands) or any(frame["result"] != "ok" for frame in frames):
        raise ValueError("Native scenario rejected.")
    executions = [
        event
        for frame in frames
        for event in frame["events"]
        if event["kind"] == "trade"
    ]
    filled = sum(e["qty"] for e in executions)
    notional = sum(e["price"] * e["qty"] for e in executions)
    return {
        "engine": "native C++20",
        "instrument": "OFX (synthetic)",
        "price_scale": 10000,
        "commands": len(commands),
        "fills": executions,
        "executed_shares": filled,
        "notional_price_units": notional,
        "cancelled_orders": sum(
            e["kind"] == "cancelled" for f in frames for e in f["events"]
        ),
        "resting_shares": sum(o["remaining"] for o in frames[-1]["book"]),
        "book": frames[-1]["book"],
    }


def finish(job, result=None, failure=""):
    now = timezone.now()
    return (
        ResearchJob.objects.filter(
            pk=job.pk, token=job.token, state="running", lease_until__gt=now
        ).update(
            state="failed" if failure else "completed",
            result=result,
            error=failure,
            token=None,
            lease_until=None,
            finished=now,
        )
        == 1
    )


def execute_one():
    job = claim()
    if not job:
        return False
    try:
        result = native_experiment(job.parameters)
    except subprocess.TimeoutExpired:
        finish(job, failure="Native experiment exceeded five seconds.")
    except (OSError, ValueError, TypeError, KeyError, subprocess.CalledProcessError):
        finish(job, failure="Native experiment unavailable or invalid.")
    else:
        finish(job, result=result)
    return True
