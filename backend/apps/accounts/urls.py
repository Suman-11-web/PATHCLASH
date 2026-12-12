from django.urls import path
from .views import (
    GuestSessionView,
    LeaderboardView,
    LoginView,
    LogoutView,
    MeView,
    PlayerPublicProfileView,
    RegisterView,
)

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("guest/", GuestSessionView.as_view(), name="auth-guest"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("leaderboard/", LeaderboardView.as_view(), name="auth-leaderboard"),
    path("players/<str:username>/", PlayerPublicProfileView.as_view(), name="player-profile"),
]
