from __future__ import annotations

import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .achievements import ensure_achievement_catalog
from .models import (
    Achievement,
    DirectChallenge,
    Friendship,
    PasswordResetToken,
    PlayerAchievement,
    PlayerBlock,
    PlayerProfile,
    PlayerReport,
    RatingHistory,
    Season,
    get_rating_division,
)

User = get_user_model()
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,24}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
AVATAR_COLORS = ("#8B5CF6", "#22D3EE", "#22C55E", "#F59E0B", "#EC4899", "#60A5FA")


def _generate_unique_username(display_name: str, email: str = "") -> str:
    seed = re.sub(r"[^a-zA-Z0-9_]", "", (display_name or email.split("@")[0] or "player").replace(" ", "_")).lower()
    if len(seed) < 3:
        seed = f"player_{seed}" if seed else "player"
    base = seed[:17]
    candidate = base
    while User.objects.filter(username__iexact=candidate).exists():
        candidate = f"{base[:16]}_{secrets.token_hex(2)}"
    return candidate


def serialize_profile(profile: PlayerProfile, *, include_private: bool = False) -> dict:
    total = profile.wins + profile.losses + profile.draws
    win_rate = round((profile.wins / total) * 100, 1) if total > 0 else 0.0
    data = {
        "id": profile.user_id,
        "username": profile.user.username,
        "display_name": profile.display_name,
        "is_guest": profile.is_guest,
        "avatar_color": profile.avatar_color,
        "elo_rating": profile.elo_rating,
        "peak_rating": profile.peak_rating,
        "clash_rp": profile.clash_rp,
        "current_streak": profile.current_streak,
        "best_win_streak": profile.best_win_streak,
        "rated_games_played": profile.rated_games_played,
        "demotion_shield_games": profile.demotion_shield_games,
        "recent_form": list(profile.recent_form or []),
        "division": get_rating_division(profile.elo_rating),
        "wins": profile.wins,
        "losses": profile.losses,
        "draws": profile.draws,
        "total_matches": total,
        "win_rate": win_rate,
    }
    if include_private:
        data["email"] = profile.user.email or None
        data["is_staff"] = bool(profile.user.is_staff)
        data["is_superuser"] = bool(profile.user.is_superuser)
        data["is_suspended"] = bool(profile.is_suspended)
        data["privacy"] = {
            "profile_public": profile.profile_public,
            "allow_friend_requests": profile.allow_friend_requests,
            "show_online_status": profile.show_online_status,
            "default_public_replays": profile.default_public_replays,
        }
    return data


def get_or_create_profile(user) -> PlayerProfile:
    # Fast path: reuse select_related("profile") cache when already fetched
    if hasattr(user, "_state") and "profile" in user._state.fields_cache:
        cached = user._state.fields_cache["profile"]
        if cached is not None:
            return cached
    profile, _ = PlayerProfile.objects.get_or_create(
        user=user,
        defaults={
            "display_name": user.username,
            "normalized_email": (user.email.strip().lower() or None) if user.email else None,
            "is_guest": False,
            "avatar_color": AVATAR_COLORS[user.id % len(AVATAR_COLORS)],
        },
    )
    if hasattr(user, "_state"):
        user._state.fields_cache["profile"] = profile
    return profile


class RegisterView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        from apps.adminpanel.models import SystemConfig

        cfg = SystemConfig.get_solo()
        if not cfg.allow_registrations:
            return Response(
                {"error": "New registrations are temporarily paused by administration."},
                status=status.HTTP_403_FORBIDDEN,
            )

        raw_username = str(request.data.get("username", "") or "").strip()
        email = str(request.data.get("email", "") or "").strip().lower()
        password = str(request.data.get("password", "") or "")
        display_name = str(request.data.get("display_name", "") or "").strip()
        avatar_color = str(request.data.get("avatar_color", "") or "").strip()
        upgrade_guest = bool(request.data.get("upgrade_guest", False))

        field_errors: dict[str, list[str]] = {}

        # 1. Strict display name validation (required, 2-24 chars)
        if not display_name:
            field_errors.setdefault("display_name", []).append("Display name is required.")
        elif len(display_name) < 2 or len(display_name) > 24:
            field_errors.setdefault("display_name", []).append(
                "Display name must be between 2 and 24 characters."
            )

        # 2. Strict email validation (required, valid format)
        if not email:
            field_errors.setdefault("email", []).append("Email address is required.")
        else:
            try:
                validate_email(email)
            except DjangoValidationError:
                field_errors.setdefault("email", []).append("Please enter a valid email address.")
            else:
                if not EMAIL_RE.match(email):
                    field_errors.setdefault("email", []).append("Please enter a valid email address.")

        # 3. Optional explicit username validation (if provided)
        if raw_username and not USERNAME_RE.match(raw_username):
            field_errors.setdefault("username", []).append(
                "Username must be 3-24 characters (letters, numbers, underscores)."
            )

        # 4. Strict password validation via Django AUTH_PASSWORD_VALIDATORS
        if not password:
            field_errors.setdefault("password", []).append("Password is required.")
        else:
            candidate_user = User(
                username=raw_username or _generate_unique_username(display_name or "player", email),
                email=email,
            )
            try:
                validate_password(password, user=candidate_user)
            except DjangoValidationError as exc:
                field_errors.setdefault("password", []).extend(list(exc.messages))

        if field_errors:
            first_msg = next(iter(field_errors.values()))[0]
            return Response(
                {"error": first_msg, "errors": field_errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Check if upgrading an existing authenticated guest session in-place
        can_upgrade_guest = False
        existing_guest_profile = None
        if upgrade_guest and request.user and request.user.is_authenticated:
            existing_guest_profile = get_or_create_profile(request.user)
            if existing_guest_profile.is_guest:
                can_upgrade_guest = True

        exclude_user_id = request.user.id if can_upgrade_guest else None

        email_qs = User.objects.filter(email__iexact=email)
        prof_email_qs = PlayerProfile.objects.filter(normalized_email=email)
        if exclude_user_id is not None:
            email_qs = email_qs.exclude(id=exclude_user_id)
            prof_email_qs = prof_email_qs.exclude(user_id=exclude_user_id)
        if email_qs.exists() or prof_email_qs.exists():
            return Response(
                {
                    "error": "An account with this email already exists. Please sign in instead.",
                    "errors": {"email": ["An account with this email already exists."]},
                },
                status=status.HTTP_409_CONFLICT,
            )

        if raw_username:
            uname_qs = User.objects.filter(username__iexact=raw_username)
            if exclude_user_id is not None:
                uname_qs = uname_qs.exclude(id=exclude_user_id)
            if uname_qs.exists():
                return Response(
                    {
                        "error": "That username is already taken.",
                        "errors": {"username": ["That username is already taken."]},
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            username = raw_username
        else:
            username = _generate_unique_username(display_name, email)

        try:
            with transaction.atomic():
                if can_upgrade_guest and existing_guest_profile is not None:
                    user = request.user
                    user.username = username
                    user.email = email
                    user.set_password(password)
                    user.save(update_fields=["username", "email", "password"])
                    existing_guest_profile.display_name = display_name[:24]
                    existing_guest_profile.normalized_email = email
                    existing_guest_profile.is_guest = False
                    if re.match(r"^#[0-9a-fA-F]{6}$", avatar_color):
                        existing_guest_profile.avatar_color = avatar_color
                    existing_guest_profile.save(
                        update_fields=["display_name", "normalized_email", "is_guest", "avatar_color"]
                    )
                    profile = existing_guest_profile
                    Token.objects.filter(user=user).delete()
                    token = Token.objects.create(user=user)
                else:
                    user = User.objects.create_user(
                        username=username,
                        email=email,
                        password=password,
                    )
                    chosen_color = (
                        avatar_color
                        if re.match(r"^#[0-9a-fA-F]{6}$", avatar_color)
                        else AVATAR_COLORS[user.id % len(AVATAR_COLORS)]
                    )
                    profile = PlayerProfile.objects.create(
                        user=user,
                        display_name=display_name[:24],
                        normalized_email=email,
                        is_guest=False,
                        avatar_color=chosen_color,
                    )
                    token, _ = Token.objects.get_or_create(user=user)
        except IntegrityError:
            return Response(
                {
                    "error": "An account with this email or username already exists.",
                    "errors": {"email": ["An account with this email already exists."]},
                },
                status=status.HTTP_409_CONFLICT,
            )

        return Response(
            {"token": token.key, "profile": serialize_profile(profile, include_private=True)},
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        identifier = str(
            request.data.get("email")
            or request.data.get("identifier")
            or request.data.get("username")
            or ""
        ).strip()
        password = str(request.data.get("password", ""))

        user = None
        if "@" in identifier:
            matched_user = User.objects.filter(email__iexact=identifier).first()
            if matched_user:
                user = authenticate(username=matched_user.username, password=password)
        else:
            user = authenticate(username=identifier, password=password)
            if user is None and identifier:
                matched_user = User.objects.filter(email__iexact=identifier).first()
                if matched_user:
                    user = authenticate(username=matched_user.username, password=password)

        if user is None:
            return Response(
                {"error": "Invalid email/username or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        profile = get_or_create_profile(user)
        if profile.is_suspended and not user.is_superuser:
            return Response(
                {"error": f"Account suspended: {profile.suspension_reason or 'Contact moderation.'}"},
                status=status.HTTP_403_FORBIDDEN,
            )

        profile.touch_online()
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "profile": serialize_profile(profile, include_private=True)})


class GuestSessionView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        from apps.adminpanel.models import SystemConfig

        cfg = SystemConfig.get_solo()
        if not cfg.allow_guest_accounts:
            return Response(
                {"error": "Guest sessions are temporarily disabled. Please sign in with a registered account."},
                status=status.HTTP_403_FORBIDDEN,
            )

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
            {"token": token.key, "profile": serialize_profile(profile, include_private=True)},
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
        if profile.is_suspended and not request.user.is_superuser:
            return Response(
                {"error": "Account suspended."},
                status=status.HTTP_403_FORBIDDEN,
            )
        profile.touch_online()
        return Response({"profile": serialize_profile(profile, include_private=True)})

    def patch(self, request):
        profile = get_or_create_profile(request.user)
        if profile.is_suspended and not request.user.is_superuser:
            return Response(
                {"error": "Account suspended."},
                status=status.HTTP_403_FORBIDDEN,
            )
        updated_fields: list[str] = []
        if "display_name" in request.data:
            new_name = str(request.data.get("display_name", "")).strip()
            if len(new_name) < 2 or len(new_name) > 24:
                return Response(
                    {"error": "Display name must be between 2 and 24 characters."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            profile.display_name = new_name
            updated_fields.append("display_name")
        if "avatar_color" in request.data:
            color = str(request.data.get("avatar_color", "")).strip()
            if re.match(r"^#[0-9a-fA-F]{6}$", color):
                profile.avatar_color = color
                updated_fields.append("avatar_color")
        if updated_fields:
            profile.save(update_fields=updated_fields)
        profile.touch_online()
        return Response({"profile": serialize_profile(profile, include_private=True)})


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth"

    def post(self, request):
        profile = get_or_create_profile(request.user)
        if profile.is_guest:
            return Response(
                {"error": "Guest sessions cannot change passwords. Create a registered account instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        current_password = str(request.data.get("current_password", ""))
        new_password = str(request.data.get("new_password", ""))

        if not request.user.check_password(current_password):
            return Response({"error": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        if len(new_password) < 8:
            return Response(
                {"error": "New password must be at least 8 characters long."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            request.user.set_password(new_password)
            request.user.save(update_fields=["password"])
            # Rotate auth token so stolen old tokens are invalidated
            Token.objects.filter(user=request.user).delete()
            new_token = Token.objects.create(user=request.user)

        return Response({"status": "password_updated", "token": new_token.key})


class PasswordResetRequestView(APIView):
    """Issues a short-lived password reset token without leaking account existence."""

    throttle_scope = "auth"

    def post(self, request):
        identifier = str(
            request.data.get("email")
            or request.data.get("identifier")
            or request.data.get("username")
            or ""
        ).strip()
        user = None
        if identifier:
            if "@" in identifier:
                user = User.objects.filter(email__iexact=identifier).first()
            else:
                user = (
                    User.objects.filter(username__iexact=identifier).first()
                    or User.objects.filter(email__iexact=identifier).first()
                )
        debug_token = None
        if user:
            prof = get_or_create_profile(user)
            if not prof.is_guest:
                tok = PasswordResetToken.issue_for(user)
                if settings.DEBUG:
                    debug_token = tok.token

        payload = {
            "status": "requested",
            "message": "If a matching permanent account exists, password recovery instructions have been issued.",
        }
        if settings.DEBUG and debug_token:
            payload["debug_reset_token"] = debug_token
        return Response(payload)


class PasswordResetConfirmView(APIView):
    throttle_scope = "auth"

    def post(self, request):
        token_str = str(request.data.get("token", "")).strip()
        new_password = str(request.data.get("new_password", ""))

        if len(new_password) < 8:
            return Response(
                {"error": "New password must be at least 8 characters long."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reset_obj = PasswordResetToken.objects.select_related("user").filter(token=token_str).first()
        if not reset_obj or not reset_obj.is_valid():
            return Response(
                {"error": "Invalid or expired password reset token."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user = reset_obj.user
            user.set_password(new_password)
            user.save(update_fields=["password"])
            reset_obj.used = True
            reset_obj.save(update_fields=["used"])
            Token.objects.filter(user=user).delete()

        return Response({"status": "password_reset_complete"})


class DeleteAccountView(APIView):
    """Self-service account deletion with password confirmation (or explicit confirm for guests)."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "auth"

    def delete(self, request):
        user = request.user
        profile = get_or_create_profile(user)
        if user.is_superuser:
            return Response(
                {"error": "Superuser accounts cannot be self-deleted via the API."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if profile.is_guest:
            if not bool(request.data.get("confirm", False)):
                return Response(
                    {"error": "Pass confirm=true to delete this guest session."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        else:
            password = str(request.data.get("password", ""))
            if not user.check_password(password):
                return Response(
                    {"error": "Incorrect password. Account deletion cancelled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        with transaction.atomic():
            Token.objects.filter(user=user).delete()
            user.delete()

        return Response({"status": "account_deleted"})


class PrivacySettingsView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "auth"

    def get(self, request):
        p = get_or_create_profile(request.user)
        return Response(
            {
                "privacy": {
                    "profile_public": p.profile_public,
                    "allow_friend_requests": p.allow_friend_requests,
                    "show_online_status": p.show_online_status,
                    "default_public_replays": p.default_public_replays,
                }
            }
        )

    def patch(self, request):
        p = get_or_create_profile(request.user)
        for field in (
            "profile_public",
            "allow_friend_requests",
            "show_online_status",
            "default_public_replays",
        ):
            if field in request.data:
                setattr(p, field, bool(request.data[field]))
        p.save(
            update_fields=[
                "profile_public",
                "allow_friend_requests",
                "show_online_status",
                "default_public_replays",
            ]
        )
        return self.get(request)


class PlayerBlockView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def get(self, request):
        blocks = PlayerBlock.objects.filter(blocker=request.user).select_related("blocked")
        return Response(
            {
                "blocked_players": [
                    {
                        "username": b.blocked.username,
                        "display_name": get_or_create_profile(b.blocked).display_name,
                        "created_at": b.created_at.isoformat(),
                    }
                    for b in blocks
                ]
            }
        )

    def post(self, request):
        target_username = str(request.data.get("username", "")).strip()
        target = User.objects.filter(username__iexact=target_username).first()
        if not target:
            return Response({"error": "Player not found."}, status=status.HTTP_404_NOT_FOUND)
        if target.id == request.user.id:
            return Response({"error": "You cannot block yourself."}, status=status.HTTP_400_BAD_REQUEST)
        PlayerBlock.objects.get_or_create(blocker=request.user, blocked=target)
        return Response({"blocked": target.username}, status=status.HTTP_201_CREATED)

    def delete(self, request, username: str = ""):
        target_username = username or str(request.data.get("username", "")).strip()
        deleted, _ = PlayerBlock.objects.filter(
            blocker=request.user, blocked__username__iexact=target_username
        ).delete()
        if not deleted:
            return Response({"error": "Block entry not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response({"unblocked": target_username})


class PlayerReportCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def post(self, request):
        reported_username = str(request.data.get("username", "")).strip()
        category = str(request.data.get("category", "other")).strip().lower()
        details = str(request.data.get("details", "")).strip()[:1000]
        match_id = request.data.get("match_id") or None

        target = User.objects.filter(username__iexact=reported_username).first()
        if not target:
            return Response({"error": "Reported player not found."}, status=status.HTTP_404_NOT_FOUND)
        if target.id == request.user.id:
            return Response({"error": "You cannot report yourself."}, status=status.HTTP_400_BAD_REQUEST)
        valid_cats = {"cheating", "stalling", "harassment", "inappropriate_name", "other"}
        if category not in valid_cats:
            category = "other"

        report = PlayerReport.objects.create(
            reporter=request.user,
            reported_player=target,
            match_id=match_id,
            category=category,
            details=details,
        )
        return Response({"report_id": report.id, "status": report.status}, status=status.HTTP_201_CREATED)


class PublicStatusView(APIView):
    """Non-sensitive global status: maintenance banner, active announcements, active season & enabled themes."""

    throttle_scope = "poll"

    def get(self, request):
        from apps.adminpanel.models import Announcement, DEFAULT_THEMES, SystemConfig

        cfg = SystemConfig.get_solo()
        announcements = [
            {
                "id": a.id,
                "title": a.title,
                "body": a.body,
                "severity": a.severity,
                "created_at": a.created_at.isoformat(),
            }
            for a in Announcement.objects.filter(is_active=True)[:5]
        ]
        active_season = Season.objects.filter(is_active=True).first()
        return Response(
            {
                "maintenance_mode": cfg.maintenance_mode,
                "maintenance_message": cfg.maintenance_message if cfg.maintenance_mode else "",
                "announcements": announcements,
                "active_season": (
                    {"code": active_season.code, "name": active_season.name}
                    if active_season
                    else None
                ),
                "enabled_themes": cfg.enabled_themes_json or DEFAULT_THEMES,
            }
        )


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

        viewer_id = request.user.id if request.user.is_authenticated else None
        is_owner = viewer_id == profile.user_id
        is_admin = bool(request.user.is_authenticated and (request.user.is_staff or request.user.is_superuser))

        if not profile.profile_public and not is_owner and not is_admin:
            return Response(
                {
                    "profile": {
                        "id": profile.user_id,
                        "username": profile.user.username,
                        "display_name": profile.display_name,
                        "avatar_color": profile.avatar_color,
                        "is_guest": profile.is_guest,
                        "elo_rating": profile.elo_rating,
                        "peak_rating": profile.peak_rating,
                        "division": get_rating_division(profile.elo_rating),
                        "wins": 0,
                        "losses": 0,
                        "draws": 0,
                    },
                    "is_private": True,
                    "member_since": profile.created_at.isoformat(),
                    "rating_history": [],
                    "mode_stats": {},
                    "achievements": [],
                    "puzzle_stats": {"puzzle_rating": 1200, "solved_count": 0, "daily_streak": 0, "best_streak": 0},
                    "recent_matches": [],
                }
            )

        ensure_achievement_catalog()
        user = profile.user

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

        all_finished = GameMatch.objects.filter(
            Q(player1=user) | Q(player2=user) | Q(player3=user) | Q(player4=user),
            status="finished",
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

        mode_filter = request.query_params.get("mode", "").strip().lower()
        result_filter = request.query_params.get("result", "").strip().lower()
        matches_qs = (
            GameMatch.objects.filter(
                Q(player1=user) | Q(player2=user) | Q(player3=user) | Q(player4=user)
            )
            .select_related("player1", "player2", "player3", "player4")
            .order_by("-created_at")
        )
        if mode_filter in ("ranked", "quick", "friend", "four_player", "tournament"):
            matches_qs = matches_qs.filter(mode=mode_filter)
        if result_filter == "win":
            matches_qs = matches_qs.filter(status="finished", winner=user)
        elif result_filter == "loss":
            matches_qs = matches_qs.filter(status="finished", winner__isnull=False).exclude(winner=user)
        elif result_filter == "draw":
            matches_qs = matches_qs.filter(status="finished", winner__isnull=True)

        recent_matches = []
        for m in matches_qs[:25]:
            participant_ids = {p_id for p_id in (m.player1_id, m.player2_id, m.player3_id, m.player4_id) if p_id}
            can_view_replay = m.is_public_replay or viewer_id in participant_ids or is_admin
            seat_users = [p for p in (m.player1, m.player2, m.player3, m.player4) if p]
            recent_matches.append(
                {
                    "id": str(m.id),
                    "mode": m.mode,
                    "player_count": m.player_count,
                    "status": m.status,
                    "board_size": m.board_size,
                    "ply": m.state_json.get("ply", 0),
                    "win_reason": m.win_reason,
                    "winner_id": m.winner_id,
                    "is_public_replay": m.is_public_replay,
                    "can_view_replay": can_view_replay,
                    "players": [serialize_profile(get_or_create_profile(u)) for u in seat_users],
                    "created_at": m.created_at.isoformat(),
                }
            )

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

        pstats = PlayerPuzzleStats.objects.filter(user=user).first()
        puzzle_stats = {
            "puzzle_rating": pstats.puzzle_rating if pstats else 1200,
            "solved_count": pstats.solved_count if pstats else 0,
            "daily_streak": pstats.daily_streak if pstats else 0,
            "best_streak": pstats.best_streak if pstats else 0,
        }

        return Response(
            {
                "profile": serialize_profile(profile, include_private=is_owner),
                "is_private": False,
                "member_since": profile.created_at.isoformat(),
                "rating_history": rating_history,
                "mode_stats": mode_stats,
                "achievements": achievements,
                "puzzle_stats": puzzle_stats,
                "recent_matches": recent_matches,
            }
        )


def _next_division_progress(elo: int) -> dict:
    tiers = [
        (0, 1100, "Bronze", "Silver"),
        (1100, 1300, "Silver", "Gold"),
        (1300, 1500, "Gold", "Platinum"),
        (1500, 1700, "Platinum", "Diamond"),
        (1700, 1900, "Diamond", "Grandmaster"),
    ]
    for floor, ceil, _cur, nxt in tiers:
        if elo < ceil:
            span = max(1, ceil - floor)
            pct = max(0, min(100, round(((elo - floor) / span) * 100)))
            return {
                "next_division": nxt,
                "pts_to_next": ceil - elo,
                "progress_pct": pct,
            }
    return {"next_division": None, "pts_to_next": 0, "progress_pct": 100}


class LeaderboardView(APIView):
    """Pro-Max database-driven global, seasonal, weekly, and monthly rankings with mode filters, Clash RP & live telemetry."""

    throttle_scope = "poll"

    def get(self, request):
        from apps.puzzles.models import PlayerPuzzleStats

        period = request.query_params.get("period", "global").strip().lower()
        mode_filter = request.query_params.get("mode", "all").strip().lower()
        query = request.query_params.get("q", "").strip()

        base_qs = PlayerProfile.objects.filter(is_guest=False, is_suspended=False).select_related("user")
        qs = base_qs
        if query:
            qs = qs.filter(Q(user__username__icontains=query) | Q(display_name__icontains=query))

        active_season = Season.objects.filter(is_active=True).first()
        season_info = (
            {"code": active_season.code, "name": active_season.name} if active_season else None
        )

        # Preload puzzle stats map for telemetry & puzzles mode
        puzzle_map = {
            ps.user_id: {"puzzle_rating": ps.puzzle_rating, "puzzles_solved": ps.solved_count}
            for ps in PlayerPuzzleStats.objects.all()
        }

        if mode_filter == "puzzles":
            all_profiles = list(qs)
            all_profiles.sort(
                key=lambda p: (
                    puzzle_map.get(p.user_id, {}).get("puzzle_rating", 1200),
                    puzzle_map.get(p.user_id, {}).get("puzzles_solved", 0),
                    p.clash_rp,
                ),
                reverse=True,
            )
            players = []
            for idx, p in enumerate(all_profiles[:50], start=1):
                row = serialize_profile(p)
                pinfo = puzzle_map.get(p.user_id, {"puzzle_rating": 1200, "puzzles_solved": 0})
                row["rank"] = idx
                row["rank_delta"] = 0
                row["puzzle_rating"] = pinfo["puzzle_rating"]
                row["puzzles_solved"] = pinfo["puzzles_solved"]
                players.append(row)
        elif period in ("weekly", "monthly", "seasonal") or mode_filter in ("ranked", "bot_gauntlet"):
            rh_filter = Q()
            if period in ("weekly", "monthly", "seasonal"):
                if period == "seasonal" and active_season:
                    cutoff = active_season.starts_at
                else:
                    days = 7 if period == "weekly" else 30
                    cutoff = timezone.now() - timedelta(days=days)
                rh_filter &= Q(rating_history__created_at__gte=cutoff)
            if mode_filter == "ranked":
                rh_filter &= Q(rating_history__mode__in=("ranked", "tournament"))
            elif mode_filter == "bot_gauntlet":
                rh_filter &= Q(rating_history__mode="bot_gauntlet")

            annotated = qs.annotate(
                period_delta=Sum("rating_history__delta", filter=rh_filter),
                period_rp=Sum("rating_history__rp_delta", filter=rh_filter),
                period_games=Count("rating_history", filter=rh_filter),
            )
            if period in ("weekly", "monthly", "seasonal"):
                annotated = annotated.filter(period_games__gt=0).order_by(
                    "-period_rp", "-period_delta", "-elo_rating"
                )[:50]
            else:
                annotated = annotated.filter(period_games__gt=0).order_by(
                    "-elo_rating", "-period_delta", "-clash_rp"
                )[:50]

            players = []
            for idx, p in enumerate(annotated, start=1):
                row = serialize_profile(p)
                pinfo = puzzle_map.get(p.user_id, {"puzzle_rating": 1200, "puzzles_solved": 0})
                row["rank"] = idx
                row["rank_delta"] = (p.previous_rank - idx) if p.previous_rank else 0
                row["period_delta"] = p.period_delta or 0
                row["period_rp"] = p.period_rp or 0
                row["period_games"] = p.period_games or 0
                row["puzzle_rating"] = pinfo["puzzle_rating"]
                row["puzzles_solved"] = pinfo["puzzles_solved"]
                players.append(row)
        else:
            ranked_list = list(qs.order_by("-elo_rating", "-clash_rp", "-wins")[:50])
            players = []
            for idx, p in enumerate(ranked_list, start=1):
                row = serialize_profile(p)
                pinfo = puzzle_map.get(p.user_id, {"puzzle_rating": 1200, "puzzles_solved": 0})
                row["rank"] = idx
                row["rank_delta"] = (p.previous_rank - idx) if p.previous_rank else 0
                row["puzzle_rating"] = pinfo["puzzle_rating"]
                row["puzzles_solved"] = pinfo["puzzles_solved"]
                players.append(row)

        # Authenticated player's live rank summary for the sticky Your Rank bar
        me_summary = None
        if request.user.is_authenticated:
            me_prof = get_or_create_profile(request.user)
            if not me_prof.is_guest:
                higher_count = base_qs.filter(
                    Q(elo_rating__gt=me_prof.elo_rating)
                    | Q(elo_rating=me_prof.elo_rating, clash_rp__gt=me_prof.clash_rp)
                    | Q(elo_rating=me_prof.elo_rating, clash_rp=me_prof.clash_rp, wins__gt=me_prof.wins)
                ).count()
                my_rank = higher_count + 1
                prog = _next_division_progress(me_prof.elo_rating)
                me_summary = {
                    **serialize_profile(me_prof),
                    "rank": my_rank,
                    "rank_delta": (me_prof.previous_rank - my_rank) if me_prof.previous_rank else 0,
                    "placement_remaining": max(0, 5 - me_prof.rated_games_played),
                    **prog,
                }

        return Response(
            {
                "period": period,
                "mode": mode_filter,
                "season": season_info,
                "players": players,
                "me": me_summary,
            }
        )


def count_online_players() -> int:
    window_sec = getattr(settings, "PATHCLASH_PRESENCE_WINDOW_SEC", 90)
    cutoff = timezone.now() - timedelta(seconds=window_sec)
    return (
        PlayerProfile.objects.filter(
            last_seen__gte=cutoff, is_suspended=False, show_online_status=True
        )
        .values("user_id")
        .distinct()
        .count()
    )


def _is_profile_online(profile: PlayerProfile, cutoff) -> bool:
    return bool(profile.show_online_status and profile.last_seen and profile.last_seen >= cutoff)


def _serialize_challenge(ch: DirectChallenge) -> dict:
    c1 = get_or_create_profile(ch.challenger)
    c2 = get_or_create_profile(ch.challenged)
    return {
        "id": str(ch.id),
        "challenger": serialize_profile(c1),
        "challenged": serialize_profile(c2),
        "board_size": ch.board_size,
        "walls_per_player": ch.walls_per_player,
        "time_control_sec": ch.time_control_sec,
        "increment_sec": ch.increment_sec,
        "status": ch.status,
        "match_id": str(ch.match_id) if ch.match_id else None,
        "expires_at": ch.expires_at.isoformat(),
        "created_at": ch.created_at.isoformat(),
    }


class FriendsListView(APIView):
    """Lists accepted friends (with live online presence), friend requests, and pending direct challenges."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def get(self, request):
        me = request.user
        get_or_create_profile(me).touch_online()
        now = timezone.now()
        window_sec = getattr(settings, "PATHCLASH_PRESENCE_WINDOW_SEC", 90)
        online_cutoff = now - timedelta(seconds=window_sec)

        DirectChallenge.objects.filter(status="pending", expires_at__lte=now).update(status="expired")

        rows = list(
            Friendship.objects.filter(Q(requester=me) | Q(addressee=me))
            .select_related("requester", "addressee")
            .order_by("-updated_at")
        )

        friends = []
        incoming_requests = []
        outgoing_requests = []
        for f in rows:
            other = f.addressee if f.requester_id == me.id else f.requester
            other_prof = get_or_create_profile(other)
            entry = {
                "friendship_id": f.id,
                "player": serialize_profile(other_prof),
                "is_online": _is_profile_online(other_prof, online_cutoff),
                "created_at": f.created_at.isoformat(),
            }
            if f.status == "accepted":
                friends.append(entry)
            elif f.status == "pending":
                if f.addressee_id == me.id:
                    incoming_requests.append(entry)
                else:
                    outgoing_requests.append(entry)

        friends.sort(key=lambda item: (not item["is_online"], item["player"]["display_name"].lower()))

        incoming_challenges = [
            _serialize_challenge(ch)
            for ch in DirectChallenge.objects.filter(challenged=me, status="pending", expires_at__gt=now)
            .select_related("challenger", "challenged")[:10]
        ]
        outgoing_challenges = [
            _serialize_challenge(ch)
            for ch in DirectChallenge.objects.filter(
                challenger=me, status__in=["pending", "accepted"], created_at__gte=now - timedelta(minutes=5)
            )
            .select_related("challenger", "challenged")[:10]
        ]

        return Response(
            {
                "friends": friends,
                "incoming_requests": incoming_requests,
                "outgoing_requests": outgoing_requests,
                "incoming_challenges": incoming_challenges,
                "outgoing_challenges": outgoing_challenges,
            }
        )


class FriendRequestCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def post(self, request):
        target_username = str(request.data.get("username", "")).strip()
        target = User.objects.filter(username__iexact=target_username).first()
        if not target:
            return Response({"error": "Player not found."}, status=status.HTTP_404_NOT_FOUND)
        if target.id == request.user.id:
            return Response({"error": "You cannot add yourself as a friend."}, status=status.HTTP_400_BAD_REQUEST)

        target_prof = get_or_create_profile(target)
        if not target_prof.allow_friend_requests:
            return Response({"error": "This player is not accepting friend requests."}, status=status.HTTP_403_FORBIDDEN)
        if PlayerBlock.objects.filter(
            Q(blocker=request.user, blocked=target) | Q(blocker=target, blocked=request.user)
        ).exists():
            return Response({"error": "Unable to send friend request to this player."}, status=status.HTTP_403_FORBIDDEN)

        existing = Friendship.objects.filter(
            Q(requester=request.user, addressee=target) | Q(requester=target, addressee=request.user)
        ).first()
        if existing:
            if existing.status == "accepted":
                return Response({"status": "already_friends", "friendship_id": existing.id})
            if existing.status == "pending" and existing.addressee_id == request.user.id:
                existing.status = "accepted"
                existing.save(update_fields=["status", "updated_at"])
                return Response({"status": "accepted", "friendship_id": existing.id})
            if existing.status == "declined":
                existing.requester = request.user
                existing.addressee = target
                existing.status = "pending"
                existing.save(update_fields=["requester", "addressee", "status", "updated_at"])
                return Response({"status": "pending", "friendship_id": existing.id}, status=status.HTTP_201_CREATED)
            return Response({"status": "pending", "friendship_id": existing.id})

        f = Friendship.objects.create(requester=request.user, addressee=target, status="pending")
        return Response({"status": "pending", "friendship_id": f.id}, status=status.HTTP_201_CREATED)


class FriendRespondView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def post(self, request, friendship_id: int):
        action = str(request.data.get("action", "")).strip().lower()
        f = Friendship.objects.filter(id=friendship_id).filter(
            Q(requester=request.user) | Q(addressee=request.user)
        ).first()
        if not f:
            return Response({"error": "Friend request not found."}, status=status.HTTP_404_NOT_FOUND)

        if action == "accept":
            if f.addressee_id != request.user.id:
                return Response({"error": "Only the recipient can accept a friend request."}, status=status.HTTP_403_FORBIDDEN)
            f.status = "accepted"
            f.save(update_fields=["status", "updated_at"])
            return Response({"status": "accepted", "friendship_id": f.id})
        if action == "decline":
            f.status = "declined"
            f.save(update_fields=["status", "updated_at"])
            return Response({"status": "declined", "friendship_id": f.id})
        if action == "remove":
            f.delete()
            return Response({"status": "removed"})
        return Response({"error": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)


class DirectChallengeCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def post(self, request):
        target_username = str(request.data.get("username", "")).strip()
        target = User.objects.filter(username__iexact=target_username).first()
        if not target:
            return Response({"error": "Opponent not found."}, status=status.HTTP_404_NOT_FOUND)
        if target.id == request.user.id:
            return Response({"error": "You cannot challenge yourself."}, status=status.HTTP_400_BAD_REQUEST)
        if PlayerBlock.objects.filter(
            Q(blocker=request.user, blocked=target) | Q(blocker=target, blocked=request.user)
        ).exists():
            return Response({"error": "Cannot challenge this player."}, status=status.HTTP_403_FORBIDDEN)

        board_size = int(request.data.get("board_size", 9))
        if board_size not in (7, 9, 11):
            board_size = 9
        walls_per_player = max(4, min(14, int(request.data.get("walls_per_player", 6 if board_size == 7 else 10))))
        time_control_sec = max(0, min(1800, int(request.data.get("time_control_sec", 180))))
        increment_sec = max(0, min(30, int(request.data.get("increment_sec", 2))))

        now = timezone.now()
        DirectChallenge.objects.filter(
            challenger=request.user, challenged=target, status="pending"
        ).update(status="cancelled")

        ch = DirectChallenge.objects.create(
            challenger=request.user,
            challenged=target,
            board_size=board_size,
            walls_per_player=walls_per_player,
            time_control_sec=time_control_sec,
            increment_sec=increment_sec,
            status="pending",
            expires_at=now + timedelta(minutes=2),
        )
        return Response({"challenge": _serialize_challenge(ch)}, status=status.HTTP_201_CREATED)


class DirectChallengeRespondView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "reports"

    def post(self, request, challenge_id):
        from apps.games.services import create_match_from_players, serialize_match_state

        action = str(request.data.get("action", "")).strip().lower()
        with transaction.atomic():
            ch = (
                DirectChallenge.objects.select_for_update()
                .select_related("challenger", "challenged")
                .filter(id=challenge_id)
                .filter(Q(challenger=request.user) | Q(challenged=request.user))
                .first()
            )
            if not ch:
                return Response({"error": "Challenge not found."}, status=status.HTTP_404_NOT_FOUND)
            if ch.status != "pending":
                return Response({"error": f"Challenge is already {ch.status}."}, status=status.HTTP_409_CONFLICT)
            if ch.expires_at <= timezone.now():
                ch.status = "expired"
                ch.save(update_fields=["status"])
                return Response({"error": "Challenge has expired."}, status=status.HTTP_409_CONFLICT)

            if action == "cancel":
                if ch.challenger_id != request.user.id:
                    return Response({"error": "Only the challenger can cancel."}, status=status.HTTP_403_FORBIDDEN)
                ch.status = "cancelled"
                ch.save(update_fields=["status"])
                return Response({"challenge": _serialize_challenge(ch)})

            if action == "decline":
                if ch.challenged_id != request.user.id:
                    return Response({"error": "Only the challenged player can decline."}, status=status.HTTP_403_FORBIDDEN)
                ch.status = "declined"
                ch.save(update_fields=["status"])
                return Response({"challenge": _serialize_challenge(ch)})

            if action == "accept":
                if ch.challenged_id != request.user.id:
                    return Response({"error": "Only the challenged player can accept."}, status=status.HTTP_403_FORBIDDEN)
                match = create_match_from_players(
                    ch.challenger,
                    ch.challenged,
                    mode="friend",
                    board_size=ch.board_size,
                    walls_per_player=ch.walls_per_player,
                    time_control_sec=ch.time_control_sec,
                    increment_sec=ch.increment_sec,
                )
                ch.status = "accepted"
                ch.match_id = match.id
                ch.save(update_fields=["status", "match_id"])
                return Response(
                    {
                        "challenge": _serialize_challenge(ch),
                        "match": serialize_match_state(match, request_user=request.user),
                    }
                )

            return Response({"error": "Invalid action."}, status=status.HTTP_400_BAD_REQUEST)
