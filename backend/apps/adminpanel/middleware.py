"""Maintenance mode gate & lightweight API performance/error telemetry middleware."""

from __future__ import annotations

import time
from django.http import JsonResponse


MAINTENANCE_EXEMPT_PREFIXES = (
    "/api/health/",
    "/api/admin/",
    "/api/auth/login/",
    "/api/auth/logout/",
    "/api/auth/me/",
    "/api/auth/public-status/",
    "/admin/",
)


def _normalize_path_group(path: str) -> str:
    parts = [p for p in path.strip("/").split("/") if p]
    if len(parts) >= 3 and parts[0] == "api":
        return f"/api/{parts[1]}/{parts[2]}"
    if len(parts) >= 2 and parts[0] == "api":
        return f"/api/{parts[1]}"
    return path[:60]


class PathClashSystemMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ""
        is_api = path.startswith("/api/")

        # Maintenance mode enforcement (admins bypass; auth/health/status stay reachable)
        if is_api and not any(path.startswith(prefix) for prefix in MAINTENANCE_EXEMPT_PREFIXES):
            try:
                from apps.adminpanel.models import SystemConfig

                cfg = SystemConfig.get_solo()
                if cfg.maintenance_mode:
                    is_admin_req = self._is_admin_token(request)
                    if not is_admin_req:
                        return JsonResponse(
                            {
                                "error": cfg.maintenance_message,
                                "maintenance_mode": True,
                            },
                            status=503,
                        )
            except Exception:
                # Never block requests during initial migrate before tables exist
                pass

        start = time.perf_counter()
        response = self.get_response(request)
        duration_ms = round((time.perf_counter() - start) * 1000.0, 2)

        # Record lightweight API telemetry (skip admin polling & health checks to avoid noise)
        if is_api and not path.startswith("/api/health/") and not path.startswith("/api/admin/"):
            try:
                from apps.adminpanel.models import APIRequestMetric

                APIRequestMetric.objects.create(
                    path_group=_normalize_path_group(path),
                    method=request.method[:10],
                    status_code=getattr(response, "status_code", 200),
                    duration_ms=duration_ms,
                )
            except Exception:
                pass

        return response

    @staticmethod
    def _is_admin_token(request) -> bool:
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Token "):
            return False
        token_key = auth_header[6:].strip()
        if not token_key:
            return False
        try:
            from rest_framework.authtoken.models import Token

            tok = Token.objects.select_related("user").filter(key=token_key).first()
            return bool(tok and (tok.user.is_staff or tok.user.is_superuser))
        except Exception:
            return False
