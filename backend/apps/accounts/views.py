from __future__ import annotations

import re
import secrets
from datetime import timedelta

from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .achievements import ensure_achievement_catalog
from .models import Achievement, PlayerAchievement, PlayerProfile, RatingHistory, get_rating_division

User = get_user_model()
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,24}$")
AVATAR_COLORS = ("#8B5CF6", "#22D3EE", "#22C55E", "#F59E0B", "#EC4899", "#60A5FA")


def serialize_profile(profile: PlayerProfile) -> dict:
    total = profile.wins + profile.losses + profile.draws
    win_rate = round((profile.wins / total) * 100, 1) if total > 0 else 0.0
    return {
        "id": profile.user_id,
        "username": profile.user.username,
        "display_name": profile.display_name,
        "is_guest": profile.is_guest,
        "avatar_color": profile.avatar_color,
        "elo_rating": profile.elo_rating,
        "peak_rating": profile.peak_rating,
        "division": get_rating_division(profile.elo_rating),
        "wins": profile.wins,
        "losses": profile.losses,
        "draws": profile.draws,
        "total_matches": total,
        "win_rate": win_rate,
    }


def get_or_create_profile(user) -> PlayerProfile:
    profile, _ = PlayerProfile.objects.get_or_create(
        user=user,
        defaults={
            "display_name": user.username,
            "is_guest": False,
            "avatar_color": AVATAR_COLORS[user.id % len(AVATAR_COLORS)],
        },
    )
    return profile


class RegisterView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        username = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))
        display_name = str(request.data.get("display_name", username)).strip() or username

        if not USERNAME_RE.match(username):
            return Response(
                {"error": "Username must be 3-24 characters (letters, numbers, underscores)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(password) < 8:
            return Response(
                {"error": "Password must be at least 8 characters long."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if User.objects.filter(username__iexact=username).exists():
            return Response(
                {"error": "That username is already taken."},
                status=status.HTTP_409_CONFLICT,
            )

        with transaction.atomic():
            user = User.objects.create_user(username=username, password=password)
            profile = PlayerProfile.objects.create(
                user=user,
                display_name=display_name[:40],
                is_guest=False,
                avatar_color=AVATAR_COLORS[user.id % len(AVATAR_COLORS)],
            )
            token, _ = Token.objects.get_or_create(user=user)

        return Response(
            {"token": token.key, "profile": serialize_profile(profile)},
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        username = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))

        user = authenticate(username=username, password=password)
        if user is None:
            return Response(
                {"error": "Invalid username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        profile = get_or_create_profile(user)
        profile.touch_online()
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "profile": serialize_profile(profile)})


class GuestSessionView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        requested_name = str(request.data.get("display_name", "")).strip()[:24]
        suffix = secrets.token_hex(3).upper()
        username = f"guest_{suffix.lower()}"
        display_name = requested_name or f"Guest-{suffix[:4]}"

        with transaction.atomic():
            user = User.objects.create_user(
                username=username,
                password=secrets.token_urlsafe(24),
            )
            profile = PlayerProfile.objects.create(
                user=user,
                display_name=display_name,
                is_guest=True,
                avatar_color=AVATAR_COLORS[user.id % len(AVATAR_COLORS)],
            )
            token = Token.objects.create(user=user)

        return Response(
            {"token": token.key, "profile": serialize_profile(profile)},
            status=status.HTTP_201_CREATED,
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response({"status": "logged_out"})


class MeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def get(self, request):
        profile = get_or_create_profile(request.user)
        profile.touch_online()
        return Response({"profile": serialize_profile(profile)})


class PlayerPublicProfileView(APIView):
    """Full public profile with Elo history, mode breakdown, achievements, puzzle stats & filterable matches."""

    throttle_scope = "poll"

    def get(self, request, username: str):
        from apps.games.models import GameMatch
        from apps.puzzles.models import PlayerPuzzleStats

        profile = (
            PlayerProfile.objects.select_related("user")
            .filter(user__username__iexact=username)
            .first()
        )
        if not profile:
            return Response({"error": "Player not found."}, status=status.HTTP_404_NOT_FOUND)

        ensure_achievement_catalog()
        user = profile.user

        # Rating history chronological for SVG chart
        history_rows = list(
            RatingHistory.objects.filter(player=profile).order_by("created_at")[:50]
        )
        rating_history = [
            {
                "match_id": str(r.match_id),
                "rating_before": r.rating_before,
                "rating_after": r.rating_after,
                "delta": r.delta,
                "created_at": r.created_at.isoformat(),
            }
            for r in history_rows
        ]

        # Mode performance breakdown across finished matches
        all_finished = GameMatch.objects.filter(
            Q(player1=user) | Q(player2=user), status="finished"
        )
        mode_stats = {}
        for mode in ("ranked", "quick", "friend"):
            subset = all_finished.filter(mode=mode)
            total = subset.count()
            wins = subset.filter(winner=user).count()
            draws = subset.filter(winner__isnull=True).count()
            losses = total - wins - draws
            mode_stats[mode] = {
                "total": total,
                "wins": wins,
                "losses": losses,
                "draws": draws,
                "win_rate": round((wins / total) * 100, 1) if total > 0 else 0.0,
            }

        # Filterable match history
        mode_filter = request.query_params.get("mode", "").strip().lower()
        result_filter = request.query_params.get("result", "").strip().lower()
        matches_qs = (
            GameMatch.objects.filter(Q(player1=user) | Q(player2=user))
            .select_related("player1", "player2")
            .order_by("-created_at")
        )
        if mode_filter in ("ranked", "quick", "friend"):
            matches_qs = matches_qs.filter(mode=mode_filter)
        if result_filter == "win":
            matches_qs = matches_qs.filter(status="finished", winner=user)
        elif result_filter == "loss":
            matches_qs = matches_qs.filter(status="finished", winner__isnull=False).exclude(winner=user)
        elif result_filter == "draw":
            matches_qs = matches_qs.filter(status="finished", winner__isnull=True)

        viewer_id = request.user.id if request.user.is_authenticated else None
        recent_matches = []
        for m in matches_qs[:25]:
            can_view_replay = m.is_public_replay or viewer_id in (m.player1_id, m.player2_id)
            recent_matches.append(
                {
                    "id": str(m.id),
                    "mode": m.mode,
                    "status": m.status,
                    "board_size": m.board_size,
                    "ply": m.state_json.get("ply", 0),
                    "win_reason": m.win_reason,
                    "winner_id": m.winner_id,
                    "is_public_replay": m.is_public_replay,
                    "can_view_replay": can_view_replay,
                    "players": [
                        serialize_profile(get_or_create_profile(m.player1)),
                        serialize_profile(get_or_create_profile(m.player2)),
                    ],
                    "created_at": m.created_at.isoformat(),
                }
            )

        # Achievements
        unlocked_map = {
            pa.achievement_id: pa.unlocked_at.isoformat()
            for pa in PlayerAchievement.objects.filter(player=profile)
        }
        achievements = [
            {
                "code": a.code,
                "title": a.title,
                "description": a.description,
                "category": a.category,
                "icon": a.icon,
                "unlocked": a.id in unlocked_map,
                "unlocked_at": unlocked_map.get(a.id),
            }
            for a in Achievement.objects.all().order_by("id")
        ]

        # Puzzle stats
        pstats = PlayerPuzzleStats.objects.filter(user=user).first()
        puzzle_stats = {
            "puzzle_rating": pstats.puzzle_rating if pstats else 1200,
            "solved_count": pstats.solved_count if pstats else 0,
            "daily_streak": pstats.daily_streak if pstats else 0,
            "best_streak": pstats.best_streak if pstats else 0,
        }

        return Response(
            {
                "profile": serialize_profile(profile),
                "member_since": profile.created_at.isoformat(),
                "rating_history": rating_history,
                "mode_stats": mode_stats,
                "achievements": achievements,
                "puzzle_stats": puzzle_stats,
                "recent_matches": recent_matches,
            }
        )


class LeaderboardView(APIView):
    """Real database-driven global, weekly, and monthly rankings with search & divisions."""

    throttle_scope = "poll"

    def get(self, request):
        period = request.query_params.get("period", "global").strip().lower()
        query = request.query_params.get("q", "").strip()

        qs = PlayerProfile.objects.filter(is_guest=False).select_related("user")
        if query:
            qs = qs.filter(Q(user__username__icontains=query) | Q(display_name__icontains=query))

        if period in ("weekly", "monthly"):
            days = 7 if period == "weekly" else 30
            cutoff = timezone.now() - timedelta(days=days)
            qs = (
                qs.annotate(
                    period_delta=Sum(
                        "rating_history__delta",
                        filter=Q(rating_history__created_at__gte=cutoff),
                    ),
                    period_games=Count(
                        "rating_history",
                        filter=Q(rating_history__created_at__gte=cutoff),
                    ),
                )
                .filter(period_games__gt=0)
                .order_by("-period_delta", "-elo_rating")[:50]
            )
            players = []
            for idx, p in enumerate(qs, start=1):
                row = serialize_profile(p)
                row["rank"] = idx
                row["period_delta"] = p.period_delta or 0
                row["period_games"] = p.period_games or 0
                players.append(row)
        else:
            qs = qs.order_by("-elo_rating", "-wins")[:50]
            players = []
            for idx, p in enumerate(qs, start=1):
                row = serialize_profile(p)
                row["rank"] = idx
                players.append(row)

        return Response({"period": period, "players": players})


def count_online_players() -> int:
    cutoff = timezone.now() - timedelta(seconds=90)
    return PlayerProfile.objects.filter(last_seen__gte=cutoff).count()
