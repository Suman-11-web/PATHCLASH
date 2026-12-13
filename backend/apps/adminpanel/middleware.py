"""Maintenance mode gate & lightweight API performance/error telemetry middleware."""

from __future__ import annotations

import threading
import time
from typing import Optional, Tuple

from django.http import JsonResponse
from django.utils import timezone


MAINTENANCE_EXEMPT_PREFIXES = (
    "/api/health/",
    "/api/admin/",
    "/api/auth/login/",
    "/api/auth/logout/",
    "/api/auth/me/",
    "/api/auth/public-status/",
    "/admin/",
)

# Short-lived in-process cache for SystemConfig to avoid per-request SQLite reads
_CONFIG_CACHE_LOCK = threading.Lock()
_CONFIG_CACHE: Optional[Tuple[float, bool, str]] = None
_CONFIG_CACHE_TTL_SEC = 5.0

# Batched in-process buffer for APIRequestMetric to eliminate per-poll SQLite write locks
_METRIC_BUFFER_LOCK = threading.Lock()
_METRIC_BUFFER: list[dict] = []
_METRIC_LAST_FLUSH: float = time.monotonic()
_METRIC_FLUSH_BATCH_SIZE = 30
_METRIC_FLUSH_INTERVAL_SEC = 15.0


def invalidate_system_config_cache() -> None:
    """Clears cached SystemConfig immediately when an admin updates settings."""
    global _CONFIG_CACHE
    with _CONFIG_CACHE_LOCK:
        _CONFIG_CACHE = None


def flush_api_metrics(*, force: bool = False) -> None:
    """Flushes buffered API metrics in a single bulk_create transaction."""
    global _METRIC_LAST_FLUSH
    now_mono = time.monotonic()
    with _METRIC_BUFFER_LOCK:
        if not _METRIC_BUFFER:
            return
        if (
            not force
            and len(_METRIC_BUFFER) < _METRIC_FLUSH_BATCH_SIZE
            and (now_mono - _METRIC_LAST_FLUSH) < _METRIC_FLUSH_INTERVAL_SEC
        ):
            return
        batch = _METRIC_BUFFER[:]
        _METRIC_BUFFER.clear()
        _METRIC_LAST_FLUSH = now_mono

    try:
        from apps.adminpanel.models import APIRequestMetric

        APIRequestMetric.objects.bulk_create(
            [APIRequestMetric(**item) for item in batch],
            batch_size=50,
        )
    except Exception:
        pass


def _get_maintenance_state() -> Tuple[bool, str]:
    global _CONFIG_CACHE
    now_mono = time.monotonic()
    with _CONFIG_CACHE_LOCK:
        if _CONFIG_CACHE is not None and (now_mono - _CONFIG_CACHE[0]) < _CONFIG_CACHE_TTL_SEC:
            return _CONFIG_CACHE[1], _CONFIG_CACHE[2]

    from apps.adminpanel.models import SystemConfig

    cfg = SystemConfig.get_solo()
    state = (bool(cfg.maintenance_mode), str(cfg.maintenance_message or ""))
    with _CONFIG_CACHE_LOCK:
        _CONFIG_CACHE = (now_mono, state[0], state[1])
    return state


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
                maintenance_mode, maintenance_message = _get_maintenance_state()
                if maintenance_mode:
                    is_admin_req = self._is_admin_token(request)
                    if not is_admin_req:
                        return JsonResponse(
                            {
                                "error": maintenance_message,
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

        # Buffer lightweight API telemetry to avoid per-poll SQLite write-lock contention
        if is_api and not path.startswith("/api/health/") and not path.startswith("/api/admin/"):
            status_code = getattr(response, "status_code", 200)
            with _METRIC_BUFFER_LOCK:
                _METRIC_BUFFER.append(
                    {
                        "path_group": _normalize_path_group(path),
                        "method": request.method[:10],
                        "status_code": status_code,
                        "duration_ms": duration_ms,
                        "created_at": timezone.now(),
                    }
                )
                should_flush = (
                    status_code >= 500
                    or len(_METRIC_BUFFER) >= _METRIC_FLUSH_BATCH_SIZE
                    or (time.monotonic() - _METRIC_LAST_FLUSH) >= _METRIC_FLUSH_INTERVAL_SEC
                )
            if should_flush:
                flush_api_metrics(force=status_code >= 500)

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
