import json
import re
from dataclasses import asdict
from datetime import timedelta
from functools import wraps
from uuid import UUID

from django.contrib.auth import authenticate, login, logout, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction, IntegrityError
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import render
from django.utils import timezone

from broker.core import FakeBroker, Ticket, Refused, validate
from .models import WorkspaceItem, FakeAccount, Review

KINDS = {
    "watchlist",
    "research",
    "experiment",
    "portfolio",
    "backtest",
    "comparison",
    "note",
    "derivative",
    "preference",
    "bookmark",
}
User = get_user_model()


def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def csrf_failure(request, reason=""):
    return error("CSRF token required.", 403)


def endpoint(methods, private=True):
    def decorator(fn):
        @wraps(fn)
        def run(request, **kwargs):
            if request.method not in methods:
                return error("Method unavailable.", 405)
            if private and not request.user.is_authenticated:
                return error("Sign in required.", 401)
            try:
                payload = {}
                if request.method in ("POST", "PUT", "DELETE") and request.body:
                    if request.content_type != "application/json":
                        return error("Expected application/json.", 415)
                    payload = json.loads(request.body)
                    if not isinstance(payload, dict):
                        return error("Expected a JSON object.")
                return fn(request, payload, **kwargs)
            except (ValueError, TypeError, ValidationError, RecursionError):
                return error("Request failed validation.")

        return run

    return decorator


def home(request):
    return render(request, "desk.html")


@endpoint(["GET"], False)
def session(request, data):
    return JsonResponse(
        {
            "environment": "local fake broker",
            "username": request.user.get_username(),
            "csrf": get_token(request),
        }
    )


@endpoint(["POST"], False)
def register(request, data):
    name, password = data.get("username"), data.get("password")
    if (
        not isinstance(name, str)
        or not re.fullmatch(r"[A-Za-z0-9_-]{3,40}", name)
        or not isinstance(password, str)
        or len(password) > 256
    ):
        return error("Use a 3–40 character handle and a 12–256 character password.")
    validate_password(password)
    try:
        with transaction.atomic():
            user = User.objects.create_user(username=name, password=password)
            FakeAccount.objects.create(owner=user)
    except IntegrityError:
        return error("Registration unavailable.", 409)
    login(request, user)
    return JsonResponse({"username": name, "csrf": get_token(request)}, status=201)


@endpoint(["POST"], False)
def sign_in(request, data):
    name, password = data.get("username"), data.get("password")
    if (
        not isinstance(name, str)
        or not isinstance(password, str)
        or len(name) > 40
        or len(password) > 256
    ):
        return error("Invalid credentials.", 401)
    user = authenticate(request, username=name, password=password)
    if user is None:
        return error("Invalid credentials.", 401)
    login(request, user)
    return JsonResponse({"username": user.username, "csrf": get_token(request)})


@endpoint(["POST"])
def sign_out(request, data):
    logout(request)
    return JsonResponse({"signed_out": True})


def item_dict(item):
    return {
        "id": str(item.id),
        "kind": item.kind,
        "title": item.title,
        "content": item.content,
        "updated": item.updated.isoformat(),
    }


def item_data(data):
    if set(data) != {"kind", "title", "content"} or data["kind"] not in KINDS:
        raise ValueError()
    if not isinstance(data["title"], str) or not 1 <= len(data["title"].strip()) <= 120:
        raise ValueError()
    if (
        data["content"] is None
        or len(json.dumps(data["content"], allow_nan=False)) > 10000
    ):
        raise ValueError()
    return data


@endpoint(["GET", "POST"])
def items(request, data):
    owned = WorkspaceItem.objects.filter(owner=request.user)
    if request.method == "GET":
        return JsonResponse(
            {"items": [item_dict(i) for i in owned.order_by("-updated")]}
        )
    with transaction.atomic():
        User.objects.select_for_update().get(pk=request.user.pk)
        if owned.count() >= 100:
            return error("Workspace contains 100 items.", 409)
        item = WorkspaceItem.objects.create(owner=request.user, **item_data(data))
    return JsonResponse(item_dict(item), status=201)


@endpoint(["GET", "PUT", "DELETE"])
def item(request, data, pk):
    with transaction.atomic():
        obj = (
            WorkspaceItem.objects.select_for_update()
            .filter(pk=pk, owner=request.user)
            .first()
        )
        if obj is None:
            return error("Item unavailable.", 404)
        if request.method == "DELETE":
            obj.delete()
            return JsonResponse({"deleted": True})
        if request.method == "PUT":
            for key, value in item_data(data).items():
                setattr(obj, key, value)
            obj.save()
        return JsonResponse(item_dict(obj))


@endpoint(["GET", "DELETE"])
def account(request, data):
    from .jobs import describe
    from .models import ResearchJob

    if request.method == "DELETE":
        if not request.user.check_password(data.get("password", "")):
            return error("Password required.", 403)
        request.user.delete()
        logout(request)
        return JsonResponse({"deleted": True})
    return JsonResponse(
        {
            "username": request.user.username,
            "jobs": [
                describe(j) for j in ResearchJob.objects.filter(owner=request.user)
            ],
            "items": [
                item_dict(i) for i in WorkspaceItem.objects.filter(owner=request.user)
            ],
            "fake": FakeAccount.objects.get(owner=request.user).state,
            "reviews": list(Review.objects.filter(owner=request.user).values()),
        }
    )


@endpoint(["GET"])
def desk(request, data):
    broker = FakeBroker(FakeAccount.objects.get(owner=request.user).state)
    return JsonResponse(
        {"environment": "fake", **broker.state, "account": asdict(broker.account())}
    )


@endpoint(["POST"])
def preview(request, data):
    ticket = Ticket.parse(data)
    with transaction.atomic():
        wallet = FakeAccount.objects.select_for_update().get(owner=request.user)
        broker = FakeBroker(wallet.state)
        if broker.state["halted"]:
            return error("New orders disabled.", 409)
        validate(ticket, broker.account())
        pending = Review.objects.filter(owner=request.user, used=False)
        pending.filter(expires__lt=timezone.now()).delete()
        if pending.count() >= 25:
            return error("Too many outstanding reviews.", 429)
        review = Review.objects.create(
            owner=request.user,
            ticket=asdict(ticket),
            expires=timezone.now() + timedelta(seconds=45),
        )
    return JsonResponse(
        {
            "environment": "fake",
            "id": review.id,
            "ticket": review.ticket,
            "expires": review.expires,
        },
        status=201,
    )


@endpoint(["POST"])
def confirm(request, data, pk):
    if set(data) != {"confirm"} or data["confirm"] != str(pk):
        return error("Confirm the exact review identifier.")
    with transaction.atomic():
        wallet = FakeAccount.objects.select_for_update().get(owner=request.user)
        review = (
            Review.objects.select_for_update().filter(pk=pk, owner=request.user).first()
        )
        if review is None:
            return error("Review unavailable.", 404)
        if review.used or review.expires <= timezone.now():
            return error("Review already used or expired.", 409)
        broker = FakeBroker(wallet.state)
        try:
            order = broker.submit(Ticket.parse(review.ticket), str(pk))
        except Refused as exc:
            return error(str(exc), 409)
        wallet.state = broker.state
        wallet.save()
        review.used = True
        review.save()
        return JsonResponse(order)


@endpoint(["POST"])
def desk_action(request, data, action):
    with transaction.atomic():
        wallet = FakeAccount.objects.select_for_update().get(owner=request.user)
        broker = FakeBroker(wallet.state)
        if action in ("halt", "resume") and not data:
            broker.state["halted"] = action == "halt"
        elif action in ("cancel", "step") and set(data) == {"client_id"}:
            client_id = str(UUID(data["client_id"]))
            try:
                (broker.cancel if action == "cancel" else broker.advance)(client_id)
            except Refused as exc:
                return error(str(exc), 409)
        else:
            return error("Unknown operation.")
        wallet.state = broker.state
        wallet.save()
    return JsonResponse({"environment": "fake", "state": broker.state})
