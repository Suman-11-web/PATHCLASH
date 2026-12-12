"""Server-authoritative Super Admin API views for PathClash."""

from __future__ import annotations

import os
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.db.models import Avg, Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.achievements import ensure_achievement_catalog
from apps.accounts.models import (
    Achievement,
    PlayerProfile,
    PlayerReport,
    RatingHistory,
    Season,
)
from apps.accounts.views import count_online_players, get_or_create_profile, serialize_profile
from apps.games.engine import apply_move
from apps.games.services import dict_to_engine_state
from apps.games.models import GameMatch, GameRoom
from apps.matchmaking.models import MatchmakingTicket
from apps.puzzles.models import Puzzle
from apps.tournaments.models import Tournament
from .models import AdminAuditLog, Announcement, APIRequestMetric, DEFAULT_THEMES, SystemConfig

User = get_user_model()


def log_admin_action(admin_user, action: str, target_type: str, target_id: str, summary: str, metadata: dict | None = None) -> None:
    AdminAuditLog.objects.create(
        admin_user=admin_user,
        action=action,
        target_type=target_type,
        target_id=str(target_id),
        summary=summary[:280],
        metadata_json=metadata or {},
    )


class AdminBaseView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    throttle_scope = "admin"


class AdminOverviewView(AdminBaseView):
    """Real database-driven platform health, counts, and API performance/error summary."""

    def get(self, request):
        cfg = SystemConfig.get_solo()
        cutoff_24h = timezone.now() - timedelta(hours=24)

        # Database journal mode & size
        db_engine = connection.vendor
        journal_mode = "n/a"
        db_size_kb = 0
        if db_engine == "sqlite":
            try:
                with connection.cursor() as cur:
                    cur.execute("PRAGMA journal_mode;")
                    row = cur.fetchone()
                    journal_mode = str(row[0]).upper() if row else "UNKNOWN"
            except Exception:
                journal_mode = "UNKNOWN"
            db_path = connection.settings_dict.get("NAME", "")
            if db_path and os.path.exists(str(db_path)):
                db_size_kb = round(os.path.getsize(str(db_path)) / 1024, 1)

        # API metrics over last 24h
        recent_metrics = APIRequestMetric.objects.filter(created_at__gte=cutoff_24h)
        agg = recent_metrics.aggregate(
            total=Count("id"),
            avg_ms=Avg("duration_ms"),
            errors_4xx=Count("id", filter=Q(status_code__gte=400, status_code__lt=500)),
            errors_5xx=Count("id", filter=Q(status_code__gte=500)),
        )
        top_endpoints = list(
            recent_metrics.values("path_group")
            .annotate(
                requests=Count("id"),
                avg_ms=Avg("duration_ms"),
                errors=Count("id", filter=Q(status_code__gte=400)),
            )
            .order_by("-requests")[:8]
        )
        for ep in top_endpoints:
            ep["avg_ms"] = round(ep["avg_ms"] or 0.0, 2)

        # Auto-prune very old metrics (> 7 days) so SQLite stays compact
        APIRequestMetric.objects.filter(created_at__lt=timezone.now() - timedelta(days=7)).delete()

        active_season = Season.objects.filter(is_active=True).first()

        return Response(
            {
                "health": {
                    "status": "maintenance" if cfg.maintenance_mode else "healthy",
                    "db_engine": db_engine,
                    "sqlite_journal_mode": journal_mode,
                    "db_size_kb": db_size_kb,
                    "server_time": timezone.now().isoformat(),
                },
                "counts": {
                    "registered_users": PlayerProfile.objects.filter(is_guest=False).count(),
                    "guest_accounts": PlayerProfile.objects.filter(is_guest=True).count(),
                    "suspended_users": PlayerProfile.objects.filter(is_suspended=True).count(),
                    "online_players": count_online_players(),
                    "active_rooms": GameRoom.objects.filter(status="waiting").count(),
                    "ongoing_matches": GameMatch.objects.filter(status="playing").count(),
                    "completed_matches": GameMatch.objects.filter(status="finished").count(),
                    "matchmaking_queue": MatchmakingTicket.objects.filter(status="searching").count(),
                    "open_reports": PlayerReport.objects.filter(status__in=["open", "reviewing"]).count(),
                    "tournaments_total": Tournament.objects.count(),
                    "tournaments_active": Tournament.objects.filter(status__in=["registration", "active"]).count(),
                    "puzzles_total": Puzzle.objects.count(),
                    "active_announcements": Announcement.objects.filter(is_active=True).count(),
                },
                "active_season": (
                    {"code": active_season.code, "name": active_season.name}
                    if active_season
                    else None
                ),
                "api_metrics_24h": {
                    "total_requests": agg["total"] or 0,
                    "avg_latency_ms": round(agg["avg_ms"] or 0.0, 2),
                    "errors_4xx": agg["errors_4xx"] or 0,
                    "errors_5xx": agg["errors_5xx"] or 0,
                    "top_endpoints": top_endpoints,
                },
                "config": {
                    "maintenance_mode": cfg.maintenance_mode,
                    "maintenance_message": cfg.maintenance_message,
                    "allow_guest_accounts": cfg.allow_guest_accounts,
                    "allow_registrations": cfg.allow_registrations,
                    "default_walls_2p": cfg.default_walls_2p,
                    "default_walls_4p": cfg.default_walls_4p,
                    "enabled_themes": cfg.enabled_themes_json or DEFAULT_THEMES,
                    "max_active_rooms": cfg.max_active_rooms,
                },
            }
        )


class AdminUsersView(AdminBaseView):
    def get(self, request):
        q = request.query_params.get("q", "").strip()
        account_type = request.query_params.get("type", "all").strip().lower()
        qs = PlayerProfile.objects.select_related("user").order_by("-last_seen")
        if account_type == "registered":
            qs = qs.filter(is_guest=False)
        elif account_type == "guest":
            qs = qs.filter(is_guest=True)
        elif account_type == "suspended":
            qs = qs.filter(is_suspended=True)
        if q:
            qs = qs.filter(Q(user__username__icontains=q) | Q(display_name__icontains=q))

        rows = []
        for p in qs[:60]:
            data = serialize_profile(p)
            data["is_staff"] = p.user.is_staff
            data["is_superuser"] = p.user.is_superuser
            data["is_suspended"] = p.is_suspended
            data["suspension_reason"] = p.suspension_reason
            data["last_seen"] = p.last_seen.isoformat()
            data["created_at"] = p.created_at.isoformat()
            rows.append(data)
        return Response({"users": rows})


class AdminUserModerateView(AdminBaseView):
    def post(self, request, user_id: int):
        target_user = User.objects.filter(id=user_id).first()
        if not target_user:
            return Response({"error": "User not found."}, status=status.HTTP_404_NOT_FOUND)
        profile = get_or_create_profile(target_user)
        action = str(request.data.get("action", "")).strip().lower()

        if action == "suspend":
            if target_user.is_superuser:
                return Response({"error": "Cannot suspend a superuser."}, status=status.HTTP_400_BAD_REQUEST)
            reason = str(request.data.get("reason", "Moderation action")).strip()[:240]
            profile.is_suspended = True
            profile.suspension_reason = reason
            profile.save(update_fields=["is_suspended", "suspension_reason"])
            Token.objects.filter(user=target_user).delete()
            log_admin_action(request.user, "user_suspend", "user", str(user_id), f"Suspended {target_user.username}: {reason}")
        elif action == "unsuspend":
            profile.is_suspended = False
            profile.suspension_reason = ""
            profile.save(update_fields=["is_suspended", "suspension_reason"])
            log_admin_action(request.user, "user_unsuspend", "user", str(user_id), f"Unsuspended {target_user.username}")
        elif action == "adjust_elo":
            try:
                new_elo = int(request.data.get("elo_rating"))
            except (TypeError, ValueError):
                return Response({"error": "Invalid elo_rating."}, status=status.HTTP_400_BAD_REQUEST)
            new_elo = max(100, min(3500, new_elo))
            old_elo = profile.elo_rating
            profile.elo_rating = new_elo
            profile.peak_rating = max(profile.peak_rating, new_elo)
            profile.save(update_fields=["elo_rating", "peak_rating"])
            log_admin_action(
                request.user,
                "user_adjust_elo",
                "user",
                str(user_id),
                f"Adjusted {target_user.username} Elo {old_elo} -> {new_elo}",
                {"old_elo": old_elo, "new_elo": new_elo},
            )
        elif action == "toggle_staff":
            if not request.user.is_superuser:
                return Response({"error": "Only superusers can change staff privileges."}, status=status.HTTP_403_FORBIDDEN)
            if target_user.id == request.user.id:
                return Response({"error": "Cannot modify your own staff flag."}, status=status.HTTP_400_BAD_REQUEST)
            target_user.is_staff = not target_user.is_staff
            target_user.save(update_fields=["is_staff"])
            log_admin_action(
                request.user,
                "user_toggle_staff",
                "user",
                str(user_id),
                f"Set {target_user.username} is_staff={target_user.is_staff}",
            )
        elif action == "delete_guest":
            if not profile.is_guest:
                return Response({"error": "Only guest accounts can be purged via delete_guest."}, status=status.HTTP_400_BAD_REQUEST)
            uname = target_user.username
            target_user.delete()
            log_admin_action(request.user, "guest_delete", "user", str(user_id), f"Purged guest account {uname}")
            return Response({"deleted": True, "user_id": user_id})
        else:
            return Response({"error": "Unknown moderation action."}, status=status.HTTP_400_BAD_REQUEST)

        data = serialize_profile(profile)
        data["is_staff"] = target_user.is_staff
        data["is_suspended"] = profile.is_suspended
        data["suspension_reason"] = profile.suspension_reason
        return Response({"user": data})


class AdminMatchesAndRoomsView(AdminBaseView):
    def get(self, request):
        rooms = [
            {
                "id": str(r.id),
                "code": r.code,
                "mode": r.mode,
                "player_count": r.player_count,
                "status": r.status,
                "host": r.host.username,
                "participants_count": r.participants.count(),
                "created_at": r.created_at.isoformat(),
            }
            for r in GameRoom.objects.select_related("host").order_by("-created_at")[:30]
        ]

        matches = []
        for m in (
            GameMatch.objects.select_related("player1", "player2", "player3", "player4", "winner")
            .order_by("-created_at")[:40]
        ):
            players = [p.username for p in (m.player1, m.player2, m.player3, m.player4) if p]
            matches.append(
                {
                    "id": str(m.id),
                    "mode": m.mode,
                    "player_count": m.player_count,
                    "status": m.status,
                    "ply": m.state_json.get("ply", 0),
                    "players": players,
                    "winner": m.winner.username if m.winner else None,
                    "win_reason": m.win_reason,
                    "is_public_replay": m.is_public_replay,
                    "created_at": m.created_at.isoformat(),
                }
            )

        queues = [
            {
                "id": str(t.id),
                "username": t.user.username,
                "mode": t.mode,
                "time_control_sec": t.time_control_sec,
                "status": t.status,
                "created_at": t.created_at.isoformat(),
            }
            for t in MatchmakingTicket.objects.select_related("user")
            .filter(status="searching")
            .order_by("-created_at")[:30]
        ]

        return Response({"rooms": rooms, "matches": matches, "queues": queues})


class AdminTerminateMatchView(AdminBaseView):
    def post(self, request, match_id):
        match = GameMatch.objects.filter(id=match_id).first()
        if not match:
            return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
        if match.status == "finished":
            return Response({"error": "Match is already finished."}, status=status.HTTP_400_BAD_REQUEST)
        match.status = "finished"
        match.win_reason = "admin_terminated"
        match.finished_at = timezone.now()
        match.state_version += 1
        match.save(update_fields=["status", "win_reason", "finished_at", "state_version", "updated_at"])
        log_admin_action(request.user, "match_terminate", "match", str(match.id), f"Force-terminated match {match.id}")
        return Response({"status": "terminated", "match_id": str(match.id)})


class AdminReportsView(AdminBaseView):
    def get(self, request):
        status_filter = request.query_params.get("status", "").strip().lower()
        qs = PlayerReport.objects.select_related("reporter", "reported_player", "reviewed_by")
        if status_filter in ("open", "reviewing", "resolved", "dismissed"):
            qs = qs.filter(status=status_filter)

        reports = [
            {
                "id": r.id,
                "reporter": r.reporter.username,
                "reported_player": r.reported_player.username,
                "reported_user_id": r.reported_player_id,
                "match_id": str(r.match_id) if r.match_id else None,
                "category": r.category,
                "details": r.details,
                "status": r.status,
                "resolution_note": r.resolution_note,
                "reviewed_by": r.reviewed_by.username if r.reviewed_by else None,
                "created_at": r.created_at.isoformat(),
            }
            for r in qs[:50]
        ]
        return Response({"reports": reports})


class AdminReportResolveView(AdminBaseView):
    def post(self, request, report_id: int):
        report = PlayerReport.objects.select_related("reported_player").filter(id=report_id).first()
        if not report:
            return Response({"error": "Report not found."}, status=status.HTTP_404_NOT_FOUND)
        new_status = str(request.data.get("status", "resolved")).strip().lower()
        if new_status not in ("reviewing", "resolved", "dismissed"):
            return Response({"error": "Invalid report status."}, status=status.HTTP_400_BAD_REQUEST)
        note = str(request.data.get("resolution_note", "")).strip()[:300]
        suspend_reported = bool(request.data.get("suspend_player", False))

        with transaction.atomic():
            report.status = new_status
            report.resolution_note = note
            report.reviewed_by = request.user
            if new_status in ("resolved", "dismissed"):
                report.resolved_at = timezone.now()
            report.save()

            if suspend_reported and not report.reported_player.is_superuser:
                prof = get_or_create_profile(report.reported_player)
                prof.is_suspended = True
                prof.suspension_reason = note or f"Report #{report.id} ({report.category})"
                prof.save(update_fields=["is_suspended", "suspension_reason"])
                Token.objects.filter(user=report.reported_player).delete()

        log_admin_action(
            request.user,
            "report_resolve",
            "report",
            str(report.id),
            f"Marked report #{report.id} as {new_status}" + (" + suspended player" if suspend_reported else ""),
        )
        return Response({"id": report.id, "status": report.status, "suspended_player": suspend_reported})


class AdminAnnouncementsView(AdminBaseView):
    def get(self, request):
        rows = [
            {
                "id": a.id,
                "title": a.title,
                "body": a.body,
                "severity": a.severity,
                "is_active": a.is_active,
                "created_by": a.created_by.username if a.created_by else None,
                "created_at": a.created_at.isoformat(),
            }
            for a in Announcement.objects.select_related("created_by")[:30]
        ]
        return Response({"announcements": rows})

    def post(self, request):
        title = str(request.data.get("title", "")).strip()[:120]
        body = str(request.data.get("body", "")).strip()[:600]
        severity = str(request.data.get("severity", "info")).strip().lower()
        if not title or not body:
            return Response({"error": "Title and body are required."}, status=status.HTTP_400_BAD_REQUEST)
        if severity not in ("info", "event", "warning"):
            severity = "info"
        ann = Announcement.objects.create(
            title=title,
            body=body,
            severity=severity,
            is_active=True,
            created_by=request.user,
        )
        log_admin_action(request.user, "announcement_create", "announcement", str(ann.id), f"Published announcement: {title}")
        return Response(
            {
                "announcement": {
                    "id": ann.id,
                    "title": ann.title,
                    "body": ann.body,
                    "severity": ann.severity,
                    "is_active": ann.is_active,
                    "created_at": ann.created_at.isoformat(),
                }
            },
            status=status.HTTP_201_CREATED,
        )


class AdminAnnouncementDetailView(AdminBaseView):
    def patch(self, request, ann_id: int):
        ann = Announcement.objects.filter(id=ann_id).first()
        if not ann:
            return Response({"error": "Announcement not found."}, status=status.HTTP_404_NOT_FOUND)
        if "is_active" in request.data:
            ann.is_active = bool(request.data["is_active"])
            ann.save(update_fields=["is_active"])
            log_admin_action(request.user, "announcement_toggle", "announcement", str(ann.id), f"Set announcement #{ann.id} active={ann.is_active}")
        return Response({"id": ann.id, "is_active": ann.is_active})

    def delete(self, request, ann_id: int):
        ann = Announcement.objects.filter(id=ann_id).first()
        if not ann:
            return Response({"error": "Announcement not found."}, status=status.HTTP_404_NOT_FOUND)
        title = ann.title
        ann.delete()
        log_admin_action(request.user, "announcement_delete", "announcement", str(ann_id), f"Deleted announcement: {title}")
        return Response({"deleted": True})


class AdminConfigView(AdminBaseView):
    def get(self, request):
        cfg = SystemConfig.get_solo()
        return Response(
            {
                "config": {
                    "maintenance_mode": cfg.maintenance_mode,
                    "maintenance_message": cfg.maintenance_message,
                    "allow_guest_accounts": cfg.allow_guest_accounts,
                    "allow_registrations": cfg.allow_registrations,
                    "default_walls_2p": cfg.default_walls_2p,
                    "default_walls_4p": cfg.default_walls_4p,
                    "enabled_themes": cfg.enabled_themes_json or DEFAULT_THEMES,
                    "max_active_rooms": cfg.max_active_rooms,
                }
            }
        )

    def patch(self, request):
        cfg = SystemConfig.get_solo()
        changed = []
        for field in ("maintenance_mode", "allow_guest_accounts", "allow_registrations"):
            if field in request.data:
                setattr(cfg, field, bool(request.data[field]))
                changed.append(f"{field}={getattr(cfg, field)}")
        if "maintenance_message" in request.data:
            cfg.maintenance_message = str(request.data["maintenance_message"]).strip()[:240]
            changed.append("maintenance_message")
        if "default_walls_2p" in request.data:
            cfg.default_walls_2p = max(1, min(15, int(request.data["default_walls_2p"])))
            changed.append(f"default_walls_2p={cfg.default_walls_2p}")
        if "default_walls_4p" in request.data:
            cfg.default_walls_4p = max(1, min(10, int(request.data["default_walls_4p"])))
            changed.append(f"default_walls_4p={cfg.default_walls_4p}")
        if "enabled_themes" in request.data and isinstance(request.data["enabled_themes"], list):
            valid = [t for t in request.data["enabled_themes"] if t in DEFAULT_THEMES]
            if valid:
                cfg.enabled_themes_json = valid
                changed.append("enabled_themes")
        cfg.updated_by = request.user
        cfg.save()

        log_admin_action(request.user, "config_update", "system_config", "1", f"Updated config: {', '.join(changed) or 'no-op'}")
        return self.get(request)


class AdminSeasonsView(AdminBaseView):
    def get(self, request):
        ensure_achievement_catalog()
        seasons = [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "description": s.description,
                "is_active": s.is_active,
                "starts_at": s.starts_at.isoformat(),
                "ends_at": s.ends_at.isoformat() if s.ends_at else None,
            }
            for s in Season.objects.all()
        ]
        achievements = [
            {
                "code": a.code,
                "title": a.title,
                "description": a.description,
                "category": a.category,
                "awards_count": a.awards.count(),
            }
            for a in Achievement.objects.all().order_by("id")
        ]
        return Response({"seasons": seasons, "achievements": achievements})

    def post(self, request):
        code = str(request.data.get("code", "")).strip().lower()[:32]
        name = str(request.data.get("name", "")).strip()[:80]
        description = str(request.data.get("description", "")).strip()[:240]
        activate = bool(request.data.get("is_active", True))
        if not code or not name:
            return Response({"error": "Season code and name are required."}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            if activate:
                Season.objects.filter(is_active=True).update(is_active=False)
            season, created = Season.objects.update_or_create(
                code=code,
                defaults={"name": name, "description": description, "is_active": activate},
            )
        log_admin_action(request.user, "season_upsert", "season", season.code, f"{'Created' if created else 'Updated'} season {season.name}")
        return Response(
            {"season": {"id": season.id, "code": season.code, "name": season.name, "is_active": season.is_active}},
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class AdminPuzzlesView(AdminBaseView):
    """List and create engine-validated tactical puzzles."""

    def get(self, request):
        rows = [
            {
                "slug": p.slug,
                "title": p.title,
                "difficulty": p.difficulty,
                "category": p.category,
                "rating": p.rating,
                "order_index": p.order_index,
                "steps": len(p.solution_moves),
            }
            for p in Puzzle.objects.all()
        ]
        return Response({"puzzles": rows})

    def post(self, request):
        slug = str(request.data.get("slug", "")).strip().lower()[:64]
        title = str(request.data.get("title", "")).strip()[:120]
        description = str(request.data.get("description", "")).strip()[:400]
        difficulty = str(request.data.get("difficulty", "beginner")).strip().lower()
        category = str(request.data.get("category", "best_move")).strip().lower()
        rating = max(600, min(2600, int(request.data.get("rating", 1100))))
        hint = str(request.data.get("hint", "")).strip()[:240]
        explanation = str(request.data.get("explanation", "")).strip()[:500]
        initial_state = request.data.get("initial_state")
        solution_moves = request.data.get("solution_moves")
        opponent_replies = request.data.get("opponent_replies") or []

        if not slug or not title or not isinstance(solution_moves, list) or not solution_moves:
            return Response(
                {"error": "slug, title, and non-empty solution_moves list are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if Puzzle.objects.filter(slug=slug).exists():
            return Response({"error": "A puzzle with that slug already exists."}, status=status.HTTP_409_CONFLICT)

        if isinstance(initial_state, dict):
            state_dict = initial_state
        else:
            state_dict = {
                "boardSize": 9,
                "wallsPerPlayer": 10,
                "playerCount": 2,
                "players": [
                    {"id": 0, "name": "Player 1", "color": "#8B5CF6", "position": {"row": 8, "col": 4}, "wallsRemaining": 10, "goalEdge": "TOP", "eliminated": False},
                    {"id": 1, "name": "Player 2", "color": "#22D3EE", "position": {"row": 0, "col": 4}, "wallsRemaining": 10, "goalEdge": "BOTTOM", "eliminated": False},
                ],
                "walls": [],
                "currentPlayerIndex": 0,
                "status": "playing",
                "winnerId": None,
                "winReason": None,
                "ply": 0,
                "moveHistory": [],
            }
        sim_state = dict_to_engine_state(state_dict)

        # Strict server-side engine validation of every move in the solution
        for idx, move in enumerate(solution_moves):
            try:
                sim_state = apply_move(sim_state, move)
                if idx < len(opponent_replies) and sim_state.status == "playing":
                    sim_state = apply_move(sim_state, opponent_replies[idx])
            except (ValueError, KeyError, TypeError) as exc:
                return Response(
                    {"error": f"Engine rejected solution move #{idx + 1}: {exc}"},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        puzzle = Puzzle.objects.create(
            slug=slug,
            title=title,
            description=description or title,
            difficulty=difficulty if difficulty in ("beginner", "casual", "intermediate", "advanced", "expert") else "beginner",
            category=category if category in ("best_move", "wall_tactics", "multi_move") else "best_move",
            rating=rating,
            initial_state_json=state_dict,
            solution_moves=solution_moves,
            opponent_replies=opponent_replies,
            hint=hint or "Look for the shortest winning path.",
            explanation=explanation or "Validated by the PathClash rule engine.",
            order_index=Puzzle.objects.count() + 1,
        )
        log_admin_action(request.user, "puzzle_create", "puzzle", puzzle.slug, f"Created engine-validated puzzle '{puzzle.title}'")
        return Response({"puzzle": {"slug": puzzle.slug, "title": puzzle.title, "validated_steps": len(solution_moves)}}, status=status.HTTP_201_CREATED)


class AdminTournamentsView(AdminBaseView):
    def get(self, request):
        rows = [
            {
                "id": str(t.id),
                "title": t.title,
                "format": t.format,
                "visibility": t.visibility,
                "status": t.status,
                "season_label": t.season_label,
                "participants_count": t.participants.count(),
                "max_participants": t.max_participants,
                "host": t.host.username,
                "winner": t.winner.username if t.winner else None,
                "created_at": t.created_at.isoformat(),
            }
            for t in Tournament.objects.select_related("host", "winner").order_by("-created_at")[:30]
        ]
        return Response({"tournaments": rows})

    def post(self, request, tournament_id):
        t = Tournament.objects.filter(id=tournament_id).first()
        if not t:
            return Response({"error": "Tournament not found."}, status=status.HTTP_404_NOT_FOUND)
        t.status = "finished"
        t.finished_at = timezone.now()
        t.save(update_fields=["status", "finished_at"])
        log_admin_action(request.user, "tournament_close", "tournament", str(t.id), f"Closed tournament '{t.title}'")
        return Response({"id": str(t.id), "status": t.status})


class AdminAuditLogsView(AdminBaseView):
    def get(self, request):
        logs = [
            {
                "id": log.id,
                "admin": log.admin_user.username if log.admin_user else "system",
                "action": log.action,
                "target_type": log.target_type,
                "target_id": log.target_id,
                "summary": log.summary,
                "created_at": log.created_at.isoformat(),
            }
            for log in AdminAuditLog.objects.select_related("admin_user")[:80]
        ]
        return Response({"logs": logs})
