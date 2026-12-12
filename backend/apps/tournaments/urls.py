from django.urls import path

from .views import (
    TournamentCreateView,
    TournamentDetailView,
    TournamentJoinByCodeView,
    TournamentJoinView,
    TournamentListView,
    TournamentStartView,
)

urlpatterns = [
    path("", TournamentListView.as_view(), name="tournament-list"),
    path("create/", TournamentCreateView.as_view(), name="tournament-create"),
    path("join-code/", TournamentJoinByCodeView.as_view(), name="tournament-join-code"),
    path("<uuid:tournament_id>/", TournamentDetailView.as_view(), name="tournament-detail"),
    path("<uuid:tournament_id>/join/", TournamentJoinView.as_view(), name="tournament-join"),
    path("<uuid:tournament_id>/start/", TournamentStartView.as_view(), name="tournament-start"),
]
