from collections import deque
from threading import Lock
from time import monotonic
from uuid import uuid4
from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse


class Bounds:
    """Loopback single-process budget. No forwarded-address trust."""

    def __init__(self, handler):
        self.handler = handler
        self.buckets = {}
        self.lock = Lock()

    def __call__(self, request):
        request.get_host()
        request_id = uuid4().hex
        address = request.META.get("REMOTE_ADDR", "local")
        auth_path = request.path in ["/v1/login", "/v1/register"]
        key = (address, auth_path)
        now = monotonic()
        with self.lock:
            window = self.buckets.setdefault(key, deque())
            while window and window[0] < now - 60:
                window.popleft()
            limited = len(window) >= (20 if auth_path else 240)
            if not limited:
                window.append(now)
        if limited:
            result = JsonResponse({"error": "request budget exceeded"}, status=429)
        else:
            try:
                length = int(request.META.get("CONTENT_LENGTH") or 0)
                maximum = 3_800_000 if request.path == '/v1/items/import-notebook' else 16384
                if length < 0 or length > maximum:
                    raise RequestDataTooBig()
                result = self.handler(request)
            except (RequestDataTooBig, ValueError):
                result = JsonResponse({"error": "invalid request size"}, status=413)
        result["X-Request-ID"] = request_id
        result["Cache-Control"] = "no-store"
        result["Content-Security-Policy"] = (
            "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        )
        return result
