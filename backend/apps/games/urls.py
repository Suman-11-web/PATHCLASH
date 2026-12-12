from django.urls import path
from .views import (
    LobbyStatsView,
    MatchDrawView,
    MatchMoveView,
    MatchRematchView,
    MatchReplayPrivacyView,
    MatchReplayView,
    MatchResignView,
    MatchStateView,
    MyMatchHistoryView,
    RoomCreateView,
    RoomDetailView,
    RoomJoinView,
    RoomReadyView,
)

urlpatterns = [
    path("lobby/", LobbyStatsView.as_view(), name="lobby-stats"),
    path("rooms/", RoomCreateView.as_view(), name="room-create"),
    path("rooms/<str:code>/", RoomDetailView.as_view(), name="room-detail"),
    path("rooms/<str:code>/join/", RoomJoinView.as_view(), name="room-join"),
    path("rooms/<str:code>/ready/", RoomReadyView.as_view(), name="room-ready"),
    path("matches/history/", MyMatchHistoryView.as_view(), name="match-history"),
    path("matches/<uuid:match_id>/state/", MatchStateView.as_view(), name="match-state"),
    path("matches/<uuid:match_id>/move/", MatchMoveView.as_view(), name="match-move"),
    path("matches/<uuid:match_id>/resign/", MatchResignView.as_view(), name="match-resign"),
    path("matches/<uuid:match_id>/draw/", MatchDrawView.as_view(), name="match-draw"),
    path("matches/<uuid:match_id>/rematch/", MatchRematchView.as_view(), name="match-rematch"),
    path("matches/<uuid:match_id>/replay/", MatchReplayView.as_view(), name="match-replay"),
    path("matches/<uuid:match_id>/replay-privacy/", MatchReplayPrivacyView.as_view(), name="match-replay-privacy"),
]
