"""Root URL routing for PathClash API."""

from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(_request):
    return JsonResponse({"status": "ok", "service": "pathclash-api", "transport": "http-polling"})


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="api-health"),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/games/", include("apps.games.urls")),
    path("api/matchmaking/", include("apps.matchmaking.urls")),
    path("api/puzzles/", include("apps.puzzles.urls")),
    path("api/tournaments/", include("apps.tournaments.urls")),
    path("api/admin/", include("apps.adminpanel.urls")),
]
