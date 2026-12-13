from __future__ import annotations

import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.views import get_or_create_profile
from apps.games.models import GameMatch
from apps.games.services import (
    acquire_sqlite_write_lock,
    create_match_from_players_list,
    run_with_sqlite_retry,
    serialize_match_state,
)
from .models import MatchmakingTicket

logger = logging.getLogger("pathclash.matchmaking")


def _queue_heartbeat_cutoff():
    sec = int(getattr(settings, "PATHCLASH_QUEUE_HEARTBEAT_SEC", 20))
    return timezone.now() - timedelta(seconds=sec)


def _active_match_for_user(user) -> GameMatch | None:
    return (
        GameMatch.objects.filter(
            Q(player1=user) | Q(player2=user) | Q(player3=user) | Q(player4=user),
            status="playing",
        )
        .order_by("-updated_at")
        .first()
    )


def serialize_ticket(ticket: MatchmakingTicket, request_user=None) -> dict:
    payload = {
        "id": str(ticket.id),
        "mode": ticket.mode,
        "player_count": ticket.player_count,
        "time_control_sec": ticket.time_control_sec,
        "increment_sec": ticket.increment_sec,
        "status": ticket.status,
        "match_id": str(ticket.matched_match_id) if ticket.matched_match_id else None,
        "created_at": ticket.created_at.isoformat(),
    }
    if ticket.matched_match:
        payload["match"] = serialize_match_state(ticket.matched_match, request_user)
    return payload


class QueueJoinView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request):
        from apps.accounts.models import PlayerBlock

        profile = get_or_create_profile(request.user)
        if profile.is_suspended and not request.user.is_superuser:
            return Response({"error": "Your account is currently suspended."}, status=status.HTTP_403_FORBIDDEN)
        profile.touch_online()

        mode = str(request.data.get("mode", "quick"))
        if mode not in ("quick", "ranked", "four_player"):
            return Response(
                {"error": "Mode must be quick, ranked, or four_player."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if mode == "ranked" and profile.is_guest:
            return Response(
                {"error": "Ranked Arena requires a registered account. Sign up to compete!"},
                status=status.HTTP_403_FORBIDDEN,
            )

        player_count = 4 if mode == "four_player" else 2
        try:
            time_control_sec = int(request.data.get("time_control_sec", 300))
            increment_sec = int(request.data.get("increment_sec", 3))
        except (TypeError, ValueError):
            return Response({"error": "Invalid time control."}, status=status.HTTP_400_BAD_REQUEST)

        stale_cutoff = _queue_heartbeat_cutoff()
        blocked_ids = set(
            PlayerBlock.objects.filter(blocker=request.user).values_list("blocked_id", flat=True)
        ) | set(
            PlayerBlock.objects.filter(blocked=request.user).values_list("blocker_id", flat=True)
        )

        def _join() -> MatchmakingTicket:
            with transaction.atomic():
                acquire_sqlite_write_lock()

                # Reconcile stale searching tickets whose clients stopped polling
                stale_cancelled = MatchmakingTicket.objects.filter(
                    status="searching", updated_at__lt=stale_cutoff
                ).update(status="cancelled")
                if stale_cancelled:
                    logger.debug("Cancelled %d stale matchmaking ticket(s).", stale_cancelled)

                # Guard against split-brain: if user is already in an active playing match,
                # recover that match instead of spawning a second orphaned queue ticket.
                existing_match = _active_match_for_user(request.user)
                if existing_match is not None:
                    MatchmakingTicket.objects.filter(
                        user=request.user, status="searching"
                    ).update(status="cancelled")
                    recovered = MatchmakingTicket.objects.create(
                        user=request.user,
                        mode=existing_match.mode if existing_match.mode in ("quick", "ranked", "four_player") else mode,
                        player_count=existing_match.player_count,
                        time_control_sec=existing_match.time_control_sec,
                        increment_sec=existing_match.increment_sec,
                        rating_snapshot=profile.elo_rating,
                        status="matched",
                        matched_match=existing_match,
                    )
                    logger.info(
                        "QueueJoin recovered active match %s for user=%s",
                        existing_match.id,
                        request.user.username,
                    )
                    return recovered

                # Cancel any previous searching tickets for this user before enqueuing
                MatchmakingTicket.objects.filter(
                    user=request.user, status="searching"
                ).update(status="cancelled")

                # Exclude players currently in an active playing match from candidate pool
                busy_user_ids = set()
                for p1, p2, p3, p4 in GameMatch.objects.filter(status="playing").values_list(
                    "player1_id", "player2_id", "player3_id", "player4_id"
                ):
                    for uid in (p1, p2, p3, p4):
                        if uid:
                            busy_user_ids.add(uid)

                if busy_user_ids:
                    MatchmakingTicket.objects.filter(
                        status="searching", user_id__in=busy_user_ids
                    ).update(status="cancelled")

                candidates = (
                    MatchmakingTicket.objects.select_for_update()
                    .filter(
                        status="searching",
                        mode=mode,
                        player_count=player_count,
                        time_control_sec=time_control_sec,
                        increment_sec=increment_sec,
                        updated_at__gte=stale_cutoff,
                    )
                    .exclude(user=request.user)
                    .exclude(user_id__in=blocked_ids | busy_user_ids)
                    .select_related("user")
                    .order_by("created_at")
                )

                ticket = MatchmakingTicket.objects.create(
                    user=request.user,
                    mode=mode,
                    player_count=player_count,
                    time_control_sec=time_control_sec,
                    increment_sec=increment_sec,
                    rating_snapshot=profile.elo_rating,
                    status="searching",
                )

                if player_count == 4:
                    waiting = list(candidates[:3])
                    if len(waiting) == 3:
                        cand_ids = [t.id for t in waiting]
                        claimed = MatchmakingTicket.objects.filter(
                            id__in=cand_ids, status="searching"
                        ).update(status="matched")
                        if claimed == 3:
                            players = [t.user for t in waiting] + [request.user]
                            match = create_match_from_players_list(
                                players=players,
                                mode="four_player",
                                board_size=9,
                                walls_per_player=5,
                                time_control_sec=time_control_sec,
                                increment_sec=increment_sec,
                            )
                            MatchmakingTicket.objects.filter(id__in=cand_ids).update(
                                matched_match=match, updated_at=timezone.now()
                            )
                            ticket.status = "matched"
                            ticket.matched_match = match
                            ticket.save(update_fields=["status", "matched_match", "updated_at"])
                            logger.info(
                                "4P match %s created for players=%s",
                                match.id,
                                [p.username for p in players],
                            )
                else:
                    opponent_ticket = None
                    if mode == "ranked":
                        best_diff = 999999
                        for cand in candidates:
                            wait_sec = max(0, (timezone.now() - cand.created_at).total_seconds())
                            allowed_gap = 250 + int(wait_sec * 10)
                            diff = abs(cand.rating_snapshot - profile.elo_rating)
                            if diff <= allowed_gap and diff < best_diff:
                                best_diff = diff
                                opponent_ticket = cand
                    else:
                        opponent_ticket = candidates.first()

                    if opponent_ticket is not None:
                        claimed = MatchmakingTicket.objects.filter(
                            id=opponent_ticket.id, status="searching"
                        ).update(status="matched")
                        if claimed == 1:
                            match = create_match_from_players_list(
                                players=[opponent_ticket.user, request.user],
                                mode=mode,
                                board_size=9,
                                walls_per_player=10,
                                time_control_sec=time_control_sec,
                                increment_sec=increment_sec,
                            )
                            MatchmakingTicket.objects.filter(id=opponent_ticket.id).update(
                                matched_match=match, updated_at=timezone.now()
                            )
                            ticket.status = "matched"
                            ticket.matched_match = match
                            ticket.save(update_fields=["status", "matched_match", "updated_at"])
                            logger.info(
                                "2P %s match %s paired: p1=%s (ticket=%s) vs p2=%s (ticket=%s)",
                                mode,
                                match.id,
                                opponent_ticket.user.username,
                                opponent_ticket.id,
                                request.user.username,
                                ticket.id,
                            )

                if ticket.status == "searching":
                    logger.debug(
                        "User=%s enqueued searching ticket=%s mode=%s (%d+%d)",
                        request.user.username,
                        ticket.id,
                        mode,
                        time_control_sec,
                        increment_sec,
                    )

                return ticket

        ticket = run_with_sqlite_retry(_join)
        return Response({"ticket": serialize_ticket(ticket, request.user)}, status=status.HTTP_201_CREATED)


class QueueStatusView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def get(self, request, ticket_id):
        get_or_create_profile(request.user).touch_online()
        try:
            ticket = MatchmakingTicket.objects.select_related(
                "matched_match",
                "matched_match__room",
                "matched_match__player1__profile",
                "matched_match__player2__profile",
                "matched_match__player3__profile",
                "matched_match__player4__profile",
            ).get(id=ticket_id, user=request.user)
        except MatchmakingTicket.DoesNotExist:
            return Response({"error": "Matchmaking ticket not found."}, status=status.HTTP_404_NOT_FOUND)

        if ticket.status == "searching":
            # Throttle heartbeat writes to once every 4s (heartbeat window is 20s)
            # to eliminate constant SQLite write-lock contention across concurrent queues.
            now = timezone.now()
            if ticket.updated_at is None or (now - ticket.updated_at).total_seconds() >= 4.0:
                ticket.save(update_fields=["updated_at"])
        elif ticket.status == "matched" and ticket.matched_match_id:
            logger.debug(
                "QueueStatus delivered match=%s to user=%s (ticket=%s)",
                ticket.matched_match_id,
                request.user.username,
                ticket.id,
            )

        return Response({"ticket": serialize_ticket(ticket, request.user)})


class QueueCancelView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, ticket_id):
        updated = MatchmakingTicket.objects.filter(
            id=ticket_id, user=request.user, status="searching"
        ).update(status="cancelled")
        if updated:
            logger.debug("Cancelled ticket=%s for user=%s", ticket_id, request.user.username)
        return Response({"cancelled": bool(updated)})
