"""WSGI-safe origin & security-header middleware for Localhost, trusted LAN dev, Vercel & PythonAnywhere."""

from __future__ import annotations

import re
from django.conf import settings
from django.http import HttpResponse

# Always defined at module level to prevent NameError across reloads/imports
LOCAL_ORIGIN_PATTERN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
VERCEL_ORIGIN_PATTERN = re.compile(r"^https://[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)*\.vercel\.app$")
LAN_ORIGIN_PATTERN = re.compile(
    r"^http://(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$"
)
# Backwards-compatible alias
ALLOWED_ORIGIN_PATTERN = re.compile(
    r"^(http://(localhost|127\.0\.0\.1)(:\d+)?|https://[a-zA-Z0-9-]+\.vercel\.app)$"
)


def is_origin_allowed(origin: str) -> bool:
    """Validate Origin header against explicit config, Vercel production, and dev-only localhost/LAN."""
    if not origin:
        return False

    explicit = getattr(settings, "PATHCLASH_CORS_ALLOWED_ORIGINS", [])
    if origin in explicit:
        return True

    if getattr(settings, "PATHCLASH_ALLOW_VERCEL_ORIGINS", True) and VERCEL_ORIGIN_PATTERN.match(origin):
        return True

    if getattr(settings, "DEBUG", False):
        if LOCAL_ORIGIN_PATTERN.match(origin):
            return True
        if getattr(settings, "PATHCLASH_ALLOW_LAN_CORS", False) and LAN_ORIGIN_PATTERN.match(origin):
            return True

    return False


class PathClashOriginMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin", "")
        allowed = is_origin_allowed(origin)

        if request.method == "OPTIONS":
            resp = HttpResponse(status=204 if allowed else 403)
            if allowed:
                self._attach_cors_headers(resp, origin)
            self._attach_security_headers(resp)
            return resp

        response = self.get_response(request)
        if allowed:
            self._attach_cors_headers(response, origin)
        self._attach_security_headers(response)
        return response

    @staticmethod
    def _attach_cors_headers(response, origin: str) -> None:
        response["Access-Control-Allow-Origin"] = origin
        response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response["Access-Control-Max-Age"] = "600"
        response["Vary"] = "Origin"

    @staticmethod
    def _attach_security_headers(response) -> None:
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
