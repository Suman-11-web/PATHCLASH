from __future__ import annotations

from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.views import get_or_create_profile
from apps.games.services import acquire_sqlite_write_lock, run_with_sqlite_retry
from .models import Tournament, TournamentParticipant
from .services import (
    serialize_tournament_detail,
    serialize_tournament_summary,
    start_tournament,
)


class TournamentListView(APIView):
    throttle_scope = "poll"

    def get(self, request):
        status_filter = (request.query_params.get("status") or "").strip().lower()
        season_filter = (request.query_params.get("season") or "").strip()

        qs = Tournament.objects.select_related("host", "winner").prefetch_related("participants")
        if request.user.is_authenticated:
            qs = qs.filter(
                Q(visibility="public") | Q(host=request.user) | Q(participants__user=request.user)
            ).distinct()
        else:
            qs = qs.filter(visibility="public")

        if status_filter in ("registration", "active", "finished"):
            qs = qs.filter(status=status_filter)
        if season_filter:
            qs = qs.filter(season_label__iexact=season_filter)

        seasons = list(
            Tournament.objects.values_list("season_label", flat=True).distinct().order_by("season_label")
        )
        return Response(
            {
                "tournaments": [serialize_tournament_summary(t, request.user) for t in qs[:40]],
                "seasons": seasons or ["Season 1 — 2026"],
            }
        )


class TournamentCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request):
        get_or_create_profile(request.user).touch_online()

        title = str(request.data.get("title", "")).strip()
        if len(title) < 3 or len(title) > 120:
            return Response(
                {"error": "Tournament title must be between 3 and 120 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        fmt = str(request.data.get("format", "single_elimination"))
        if fmt not in ("single_elimination", "round_robin"):
            return Response({"error": "Invalid tournament format."}, status=status.HTTP_400_BAD_REQUEST)

        visibility = str(request.data.get("visibility", "public"))
        if visibility not in ("public", "private"):
            return Response({"error": "Invalid visibility."}, status=status.HTTP_400_BAD_REQUEST)

        season_label = str(request.data.get("season_label", "Season 1 — 2026")).strip()[:48] or "Season 1 — 2026"
        description = str(request.data.get("description", "")).strip()[:500]

        try:
            max_participants = int(request.data.get("max_participants", 8))
            time_control_sec = int(request.data.get("time_control_sec", 300))
            increment_sec = int(request.data.get("increment_sec", 3))
            walls_per_player = int(request.data.get("walls_per_player", 10))
        except (TypeError, ValueError):
            return Response({"error": "Invalid numeric tournament settings."}, status=status.HTTP_400_BAD_REQUEST)

        if not (2 <= max_participants <= 16):
            return Response(
                {"error": "Participant limit must be between 2 and 16."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not (60 <= time_control_sec <= 3600):
            return Response(
                {"error": "Time control must be between 60 and 3600 seconds."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not (4 <= walls_per_player <= 14):
            return Response(
                {"error": "Walls per player must be between 4 and 14."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        def _create():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                t = Tournament.objects.create(
                    title=title,
                    description=description,
                    format=fmt,
                    visibility=visibility,
                    season_label=season_label,
                    max_participants=max_participants,
                    board_size=9,
                    walls_per_player=walls_per_player,
                    time_control_sec=time_control_sec,
                    increment_sec=increment_sec,
                    host=request.user,
                )
                TournamentParticipant.objects.create(tournament=t, user=request.user, seed=1)
                return t

        tournament = run_with_sqlite_retry(_create)
        return Response(
            {"tournament": serialize_tournament_detail(tournament, request.user)},
            status=status.HTTP_201_CREATED,
        )


class TournamentDetailView(APIView):
    throttle_scope = "poll"

    def get(self, request, tournament_id):
        try:
            tournament = Tournament.objects.select_related("host", "winner").get(id=tournament_id)
        except Tournament.DoesNotExist:
            return Response({"error": "Tournament not found."}, status=status.HTTP_404_NOT_FOUND)

        if tournament.visibility == "private":
            is_member = bool(
                request.user.is_authenticated
                and (
                    tournament.host_id == request.user.id
                    or tournament.participants.filter(user=request.user).exists()
                )
            )
            code = (request.query_params.get("invite_code") or "").strip().upper()
            if not is_member and code != tournament.invite_code:
                return Response(
                    {"error": "This tournament is private. Provide a valid invitation code."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        return Response({"tournament": serialize_tournament_detail(tournament, request.user)})


def _atomic_join_tournament(tournament_lookup: dict, user, invite_code: str = ""):
    def _join():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                tournament = Tournament.objects.select_for_update().get(**tournament_lookup)
            except Tournament.DoesNotExist:
                return None, "Tournament not found.", status.HTTP_404_NOT_FOUND

            if tournament.visibility == "private" and tournament.host_id != user.id:
                already = TournamentParticipant.objects.filter(
                    tournament=tournament, user=user
                ).exists()
                if not already and invite_code.strip().upper() != tournament.invite_code:
                    return None, "Invalid private tournament invitation code.", status.HTTP_403_FORBIDDEN

            if TournamentParticipant.objects.filter(tournament=tournament, user=user).exists():
                return tournament, None, status.HTTP_200_OK

            if tournament.status != "registration":
                return None, "Tournament registration is closed.", status.HTTP_409_CONFLICT

            current_count = TournamentParticipant.objects.filter(tournament=tournament).count()
            if current_count >= tournament.max_participants:
                return None, "Tournament is already full.", status.HTTP_409_CONFLICT

            try:
                TournamentParticipant.objects.create(
                    tournament=tournament, user=user, seed=current_count + 1
                )
            except IntegrityError:
                return tournament, None, status.HTTP_200_OK

            return tournament, None, status.HTTP_200_OK

    return run_with_sqlite_retry(_join)


class TournamentJoinView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, tournament_id):
        get_or_create_profile(request.user).touch_online()
        invite_code = str(request.data.get("invite_code", ""))
        tournament, err, http_status = _atomic_join_tournament(
            {"id": tournament_id}, request.user, invite_code
        )
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"tournament": serialize_tournament_detail(tournament, request.user)})


class TournamentJoinByCodeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request):
        get_or_create_profile(request.user).touch_online()
        code = str(request.data.get("invite_code", "")).strip().upper()
        if not code:
            return Response({"error": "Invitation code is required."}, status=status.HTTP_400_BAD_REQUEST)
        tournament, err, http_status = _atomic_join_tournament(
            {"invite_code": code}, request.user, code
        )
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"tournament": serialize_tournament_detail(tournament, request.user)})


class TournamentStartView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, tournament_id):
        get_or_create_profile(request.user).touch_online()
        tournament, err, http_status = start_tournament(tournament_id, request.user)
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"tournament": serialize_tournament_detail(tournament, request.user)})
