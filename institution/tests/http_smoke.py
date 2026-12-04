"""Exercise the real loopback HTTP listener and delete the ephemeral test account."""

import argparse
from http.cookiejar import CookieJar
import json
import secrets
from urllib.request import Request, HTTPCookieProcessor, ProxyHandler, build_opener


def run(port):
    base = f"http://127.0.0.1:{port}"
    client = build_opener(ProxyHandler({}), HTTPCookieProcessor(CookieJar()))
    csrf = ""

    def request(method, path, data=None):
        nonlocal csrf
        req = Request(
            base + path,
            method=method,
            headers={"Content-Type": "application/json", "X-CSRFToken": csrf},
            data=None if data is None else json.dumps(data).encode(),
        )
        with client.open(req, timeout=3) as response:
            assert response.headers["X-Request-ID"]
            result = json.loads(response.read())
            csrf = result.get("csrf", csrf)
            return result

    with client.open(base, timeout=3) as response:
        assert b"Private workspace" in response.read()
    assert request("GET", "/v1/health")["mode"] == "fake"
    request("GET", "/v1/session")
    secret = secrets.token_urlsafe(24)
    user = "smoke_" + secrets.token_hex(5)
    request("POST", "/v1/register", {"username": user, "password": secret})
    try:
        item = request(
            "POST",
            "/v1/items",
            {"kind": "watchlist", "title": "Local check", "content": ["SIM"]},
        )
        assert request("GET", "/v1/items/" + item["id"])["content"] == ["SIM"]
        review = request(
            "POST",
            "/v1/desk/preview",
            {"symbol": "SIM", "side": "buy", "quantity": 2, "limit_cents": 1000},
        )
        ref = review["id"]
        assert (
            request("POST", "/v1/desk/reviews/" + ref, {"confirm": ref})["status"]
            == "accepted"
        )
        request("POST", "/v1/desk/step", {"client_id": ref})
        assert request("GET", "/v1/desk")["cash_cents"] == 98000
        assert request(
            "POST", "/v1/analyst", {"tool": "inspect_recovery_event", "step": 1}
        )["evidence"]["id"].endswith("#1")
    finally:
        assert request("DELETE", "/v1/account", {"password": secret})["deleted"]
    assert not request("GET", "/v1/session")["username"]
    print(
        "Loopback HTTP check passed: registration, CSRF, private record, preview, fill, evidence and account deletion"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--port", default=8765, type=int)
    run(p.parse_args().port)
