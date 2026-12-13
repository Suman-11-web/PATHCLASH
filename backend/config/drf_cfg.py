"""Production-ready Django + DRF WSGI configuration for PathClash (PythonAnywhere + Vercel)."""

from __future__ import annotations

import os
from pathlib import Path
from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F401, F403

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_ROOT = BASE_DIR / "staticfiles"


def _env_bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: list[str]) -> list[str]:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    return [item.strip() for item in raw.split(",") if item.strip()]


# Core security settings (environment-driven; never hardcode production secrets)
DEBUG = _env_bool("PATHCLASH_DEBUG", _env_bool("DJANGO_DEBUG", True))

_env_secret = os.environ.get("PATHCLASH_SECRET_KEY") or os.environ.get("DJANGO_SECRET_KEY")
if _env_secret:
    SECRET_KEY = _env_secret
elif not DEBUG:
    raise ImproperlyConfigured(
        "PATHCLASH_SECRET_KEY (or DJANGO_SECRET_KEY) must be set when DEBUG is False."
    )

# Host allowlist: explicit env list in production; localhost + optional LAN in dev
_default_hosts = ["localhost", "127.0.0.1", "[::1]"]
if DEBUG and _env_bool("PATHCLASH_ALLOW_LAN_HOSTS", True):
    _default_hosts.append("*")
ALLOWED_HOSTS = _env_list("PATHCLASH_ALLOWED_HOSTS", _default_hosts)

# Explicit CORS configuration (no hardcoded LAN IP in production)
PATHCLASH_CORS_ALLOWED_ORIGINS = _env_list("PATHCLASH_CORS_ALLOWED_ORIGINS", [])
PATHCLASH_ALLOW_VERCEL_ORIGINS = _env_bool("PATHCLASH_ALLOW_VERCEL_ORIGINS", True)
PATHCLASH_ALLOW_LAN_CORS = DEBUG and _env_bool("PATHCLASH_ALLOW_LAN_CORS", True)

INSTALLED_APPS = [
    *INSTALLED_APPS,
    "corsheaders",
    "rest_framework",
    "rest_framework.authtoken",
    "apps.accounts",
    "apps.games",
    "apps.matchmaking",
    "apps.puzzles",
    "apps.tournaments",
    "apps.adminpanel",
]

MIDDLEWARE = [
    "apps.accounts.cors.PathClashOriginMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    *MIDDLEWARE[1:],
    "apps.adminpanel.middleware.PathClashSystemMiddleware",
]

# Database: SQLite by default (PythonAnywhere compatible), optional PostgreSQL via env vars
if os.environ.get("PATHCLASH_DB_ENGINE", "sqlite").strip().lower() == "postgresql":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.environ.get("PATHCLASH_DB_NAME", "pathclash"),
            "USER": os.environ.get("PATHCLASH_DB_USER", "pathclash"),
            "PASSWORD": os.environ.get("PATHCLASH_DB_PASSWORD", ""),
            "HOST": os.environ.get("PATHCLASH_DB_HOST", "localhost"),
            "PORT": os.environ.get("PATHCLASH_DB_PORT", "5432"),
            "CONN_MAX_AGE": int(os.environ.get("PATHCLASH_DB_CONN_MAX_AGE", "60")),
        }
    }
else:
    _sqlite_path = os.environ.get("PATHCLASH_SQLITE_PATH", "").strip()
    if _sqlite_path:
        DATABASES["default"]["NAME"] = _sqlite_path
    DATABASES["default"]["OPTIONS"] = {"timeout": 20}

# Presence & match lifecycle windows (configurable via environment variables)
PATHCLASH_PRESENCE_WINDOW_SEC = int(os.environ.get("PATHCLASH_PRESENCE_WINDOW_SEC", "90"))
PATHCLASH_PRESENCE_WRITE_THROTTLE_SEC = int(
    os.environ.get("PATHCLASH_PRESENCE_WRITE_THROTTLE_SEC", "20")
)
PATHCLASH_ROOM_EXPIRY_MINUTES = int(os.environ.get("PATHCLASH_ROOM_EXPIRY_MINUTES", "15"))
PATHCLASH_ROOM_DISCONNECT_SEC = int(os.environ.get("PATHCLASH_ROOM_DISCONNECT_SEC", "12"))
PATHCLASH_ROOM_RECONNECT_GRACE_SEC = int(os.environ.get("PATHCLASH_ROOM_RECONNECT_GRACE_SEC", "35"))
PATHCLASH_ROOM_START_COUNTDOWN_SEC = int(os.environ.get("PATHCLASH_ROOM_START_COUNTDOWN_SEC", "0"))
PATHCLASH_MATCH_ABANDON_MINUTES = int(os.environ.get("PATHCLASH_MATCH_ABANDON_MINUTES", "15"))
PATHCLASH_QUEUE_EXPIRY_MINUTES = int(os.environ.get("PATHCLASH_QUEUE_EXPIRY_MINUTES", "5"))
PATHCLASH_QUEUE_HEARTBEAT_SEC = int(os.environ.get("PATHCLASH_QUEUE_HEARTBEAT_SEC", "20"))

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "pathclash": {
            "format": "[%(asctime)s] %(levelname)s %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "pathclash",
        },
    },
    "loggers": {
        "pathclash.matchmaking": {
            "handlers": ["console"],
            "level": "DEBUG" if DEBUG else "INFO",
            "propagate": False,
        },
        "pathclash.games": {
            "handlers": ["console"],
            "level": "DEBUG" if DEBUG else "INFO",
            "propagate": False,
        },
        "django.request": {
            "handlers": ["console"],
            "level": "WARNING",
            "propagate": False,
        },
    },
}

# Static files (WhiteNoise for PythonAnywhere / WSGI)
STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

# Production security hardening
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = False

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = _env_bool("PATHCLASH_SECURE_SSL_REDIRECT", True)
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = int(os.environ.get("PATHCLASH_HSTS_SECONDS", "31536000"))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = False

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",
    ],
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "auth": "60/minute",
        "moves": "180/minute",
        "poll": "600/minute",
        "matchmaking": "120/minute",
        "reports": "30/minute",
        "admin": "180/minute",
    },
    "EXCEPTION_HANDLER": "rest_framework.views.exception_handler",
}
