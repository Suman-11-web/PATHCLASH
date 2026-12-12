from pathlib import Path
from .settings import *  # noqa: F401, F403

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_ROOT = BASE_DIR / "staticfiles"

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
]

MIDDLEWARE = [
    "apps.accounts.cors.PathClashOriginMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    *MIDDLEWARE[1:],
]

DATABASES["default"]["OPTIONS"] = {"timeout": 20}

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
    },
}
