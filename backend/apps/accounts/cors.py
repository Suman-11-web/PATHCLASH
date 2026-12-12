"""Lightweight WSGI-safe origin header middleware for Vercel <-> PythonAnywhere."""

from __future__ import annotations

import re

ALLOWED_ORIGIN_PATTERN = re.compile(
    r"^(http://(localhost|127\.0\.0\.1)(:\d+)?|https://[a-zA-Z0-9-]+\.vercel\.app)$"
)


class PathClashOriginMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        origin = request.headers.get("Origin", "")
        if request.method == "OPTIONS" and ALLOWED_ORIGIN_PATTERN.match(origin):
            from django.http import HttpResponse

            resp = HttpResponse(status=204)
            self._attach_headers(resp, origin)
            return resp

        response = self.get_response(request)
        if ALLOWED_ORIGIN_PATTERN.match(origin):
            self._attach_headers(response, origin)
        return response

    @staticmethod
    def _attach_headers(response, origin: str) -> None:
        response["Access-Control-Allow-Origin"] = origin
        response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response["Vary"] = "Origin"
