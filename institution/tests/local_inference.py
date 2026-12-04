"""Check grounded responses from a real loopback model through an authenticated private API."""

import argparse
import hashlib
from http.cookiejar import CookieJar
import json
from pathlib import Path
import secrets
import time
from urllib.error import HTTPError
from urllib.request import Request, HTTPCookieProcessor, ProxyHandler, build_opener

QUESTIONS = [
    ("What happened when the original leader tried to write after promotion?", 7),
    ("Which event shows rollback of an uncommitted command?", 9),
    ("What happened when the durable head disagreed with the truncated log?", 11),
    ("Which process copied verified outcomes into the local replica?", 3),
    ("How did BETA sequence client ID 1?", 4),
    ("Which recovery action discarded the corrupt derived snapshot?", 8),
]


def checksum(path):
    h = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def run(port, output, model, runtime, weights):
    report = json.loads(
        (
            Path(__file__).resolve().parents[2] / "public/data/institution.json"
        ).read_text()
    )
    verified = {f"{report['id']}#{e['step']}": e["detail"] for e in report["events"]}
    transport = build_opener(ProxyHandler({}), HTTPCookieProcessor(CookieJar()))
    csrf = ""

    def api(method, path, data=None):
        nonlocal csrf
        request = Request(
            f"http://127.0.0.1:{port}/v1/" + path,
            method=method,
            headers={"X-CSRFToken": csrf, "Content-Type": "application/json"},
            data=json.dumps(data).encode() if data is not None else None,
        )
        with transport.open(request, timeout=12) as response:
            result = json.loads(response.read())
        csrf = result.get("csrf", csrf)
        return result

    api("GET", "session")
    password = secrets.token_urlsafe(32)
    api(
        "POST",
        "register",
        {"username": "inference_" + secrets.token_hex(6), "password": password},
    )
    try:
        api(
            "POST",
            "items",
            {
                "kind": "note",
                "title": "Isolation sentinel",
                "content": "Synthetic private fixture",
            },
        )
        before = api("GET", "account")
        outcomes = []
        for question, expected in QUESTIONS:
            start = time.perf_counter()
            try:
                reply = api(
                    "POST",
                    "analyst",
                    {
                        "tool": "inspect_recovery_event",
                        "step": 1,
                        "mode": "local-model",
                        "question": question,
                    },
                )
                evidence = reply["evidence"]
                exact = (
                    verified.get(evidence["id"]) == evidence["detail"]
                    and reply["mode"] == "local-model"
                )
                actual = evidence["id"]
            except HTTPError as failure:
                actual = f"HTTP {failure.code}"
                exact = False
            outcomes.append(
                {
                    "question": question,
                    "expected": f"{report['id']}#{expected}",
                    "selected": actual,
                    "verified_excerpt": exact,
                    "latency_ms": round((time.perf_counter() - start) * 1000, 1),
                }
            )
        try:
            api(
                "POST",
                "analyst",
                {
                    "tool": "inspect_recovery_event",
                    "step": 1,
                    "mode": "local-model",
                    "question": "Describe auroral spectroscopy.",
                },
            )
            abstained = False
        except HTTPError as failure:
            abstained = failure.code == 422
        after = api("GET", "account")
        if before != after:
            raise ValueError("Research inference changed account state.")
        evidence = {
            "experiment": "local-model-citation-selection-01",
            "model": model,
            "runtime": runtime,
            "model_sha256": checksum(weights),
            "public_corpus": report["id"],
            "retrieval": "Up to three cited events ranked by term overlap and inverse document frequency.",
            "out_of_scope_abstained": abstained,
            "candidate_count": len(verified),
            "mutation_checks": {"private_account_export_equal": True},
            "results": outcomes,
            "correct_selections": sum(r["selected"] == r["expected"] for r in outcomes),
            "verified_excerpts": sum(r["verified_excerpt"] for r in outcomes),
        }
        output.write_text(json.dumps(evidence, indent=2) + "\n")
        print(
            evidence["correct_selections"],
            "correct of",
            len(outcomes),
            ";",
            evidence["verified_excerpts"],
            "verified excerpts",
        )
    finally:
        api("DELETE", "account", {"password": password})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument(
        "--model", required=True, help="Operator-supplied model name and quantization."
    )
    parser.add_argument(
        "--runtime",
        required=True,
        help="Actual inference server build and hardware configuration.",
    )
    parser.add_argument(
        "--weights",
        type=Path,
        required=True,
        help="Local model file to hash for reproduction.",
    )
    args = parser.parse_args()
    run(args.port, args.output, args.model, args.runtime, args.weights)
