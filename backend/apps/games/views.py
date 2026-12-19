from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.db.models import Prefetch, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.views import count_online_players, get_or_create_profile, serialize_profile
from .engine import eliminate_player
from .models import (
    ACTIVE_MEMBER_STATUSES,
    ACTIVE_ROOM_STATUSES,
    GameMatch,
    GameRoom,
    MatchRematchRequest,
    RoomParticipant,
)
from .room_service import (
    _disconnect_sec,
    _reconnect_grace_sec,
    get_active_members,
    heartbeat_room_atomic,
    join_room_atomic,
    leave_room_atomic,
    reconcile_room_lifecycle,
    set_ready_atomic,
    start_room_atomic,
)
from .services import (
    ALLOWED_REACTION_EMOJIS,
    ALLOWED_REACTION_LABELS,
    REMATCH_TIMEOUT_SEC,
    acquire_sqlite_write_lock,
    apply_authoritative_move,
    compute_match_checksum,
    create_match_from_players_list,
    dict_to_engine_state,
    engine_state_to_dict,
    finalize_timeout_if_needed,
    get_match_reactions,
    get_match_spectator_count,
    get_total_spectator_count,
    process_elo_and_stats,
    reconcile_rematch_expiry,
    record_match_reaction,
    record_match_spectator,
    run_with_sqlite_retry,
    serialize_match_state,
    serialize_replay_bundle,
    sweep_stale_lifecycle,
)


ROOM_STATE_MAP = {
    "waiting": "WAITING",
    "ready": "READY",
    "starting": "STARTING",
    "started": "STARTED",
    "active": "STARTED",
    "finished": "STARTED",
    "cancelled": "CANCELLED",
    "expired": "EXPIRED",
}


def serialize_room(room: GameRoom, request_user=None) -> dict:
    active_members = get_active_members(room)
    active_match_id = str(room.started_match_id) if room.started_match_id else None
    if not active_match_id and room.status not in ("waiting", "ready"):
        latest_match = room.matches.order_by("-created_at").first()
        if latest_match:
            active_match_id = str(latest_match.id)

    host_profile = get_or_create_profile(room.host)
    viewer_member = (
        next((m for m in active_members if m.user_id == request_user.id), None)
        if request_user and request_user.is_authenticated
        else None
    )

    return {
        "id": str(room.id),
        "code": room.code,
        "mode": room.mode,
        "player_count": room.player_count,
        "status": room.status,
        "room_state": ROOM_STATE_MAP.get(room.status, room.status.upper()),
        "room_version": room.room_version,
        "board_size": room.board_size,
        "walls_per_player": room.walls_per_player,
        "time_control_sec": room.time_control_sec,
        "increment_sec": room.increment_sec,
        "is_public": room.is_public,
        "host_id": room.host_id,
        "host_username": room.host.username,
        "host_display_name": host_profile.display_name,
        "previous_host_name": room.previous_host_name or None,
        "host_migrated_at": room.host_migrated_at.isoformat() if room.host_migrated_at else None,
        "start_countdown_until": (
            room.start_countdown_until.isoformat() if room.start_countdown_until else None
        ),
        "participants": [
            {
                "seat": p.seat,
                "is_ready": p.is_ready,
                "member_status": p.status,
                "is_host": p.user_id == room.host_id,
                "joined_at": p.joined_at.isoformat(),
                "last_heartbeat_at": p.last_heartbeat_at.isoformat(),
                "profile": serialize_profile(get_or_create_profile(p.user)),
            }
            for p in active_members
        ],
        "occupied_seats": len(active_members),
        "ready_count": sum(1 for p in active_members if p.is_ready and p.status == "READY"),
        "active_match_id": active_match_id,
        "viewer_joined": viewer_member is not None,
        "viewer_is_host": bool(
            request_user and request_user.is_authenticated and room.host_id == request_user.id
        ),
        "created_at": room.created_at.isoformat(),
        "updated_at": room.updated_at.isoformat(),
    }


class ActiveSessionView(APIView):
    """Returns the authenticated player's active match, waiting room, and searching queue ticket for reload safety."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def get(self, request):
        from apps.matchmaking.models import MatchmakingTicket
        from apps.matchmaking.views import _queue_heartbeat_cutoff, serialize_ticket

        get_or_create_profile(request.user).touch_online()

        active_match = (
            GameMatch.objects.filter(
                Q(player1=request.user)
                | Q(player2=request.user)
                | Q(player3=request.user)
                | Q(player4=request.user),
                status="playing",
            )
            .select_related(
                "player1__profile",
                "player2__profile",
                "player3__profile",
                "player4__profile",
                "room",
            )
            .order_by("-updated_at")
            .first()
        )

        active_membership = (
            RoomParticipant.objects.filter(
                user=request.user,
                status__in=ACTIVE_MEMBER_STATUSES,
                room__status__in=ACTIVE_ROOM_STATUSES,
            )
            .select_related("room__host__profile")
            .order_by("-room__updated_at")
            .first()
        )

        active_ticket = (
            MatchmakingTicket.objects.filter(
                user=request.user,
                status="searching",
                updated_at__gte=_queue_heartbeat_cutoff(),
            )
            .order_by("-created_at")
            .first()
        )

        return Response(
            {
                "active_match": (
                    serialize_match_state(active_match, request.user)
                    if active_match
                    else None
                ),
                "active_match_id": str(active_match.id) if active_match else None,
                "active_match_mode": active_match.mode if active_match else None,
                "active_room": (
                    serialize_room(active_membership.room, request.user)
                    if active_membership
                    else None
                ),
                "active_ticket": (
                    serialize_ticket(active_ticket, request.user)
                    if active_ticket
                    else None
                ),
            }
        )


class LobbyStatsView(APIView):
    throttle_scope = "poll"

    def get(self, request):
        from apps.matchmaking.models import MatchmakingTicket

        if request.user.is_authenticated:
            get_or_create_profile(request.user).touch_online()

        sweep_stale_lifecycle()

        q = request.query_params.get("q", "").strip()
        mode_filter = request.query_params.get("mode", "").strip().lower()
        try:
            limit = min(50, max(1, int(request.query_params.get("limit", 15))))
            offset = max(0, int(request.query_params.get("offset", 0)))
        except ValueError:
            limit, offset = 15, 0

        active_members_prefetch = Prefetch(
            "participants",
            queryset=RoomParticipant.objects.filter(status__in=ACTIVE_MEMBER_STATUSES)
            .select_related("user__profile")
            .order_by("seat", "joined_at"),
            to_attr="_active_members_cache",
        )
        rooms_qs = (
            GameRoom.objects.filter(status__in=["waiting", "ready"], is_public=True)
            .select_related("host__profile")
            .prefetch_related(active_members_prefetch)
            .order_by("-created_at")
        )
        matches_qs = (
            GameMatch.objects.filter(status="playing")
            .select_related(
                "player1__profile",
                "player2__profile",
                "player3__profile",
                "player4__profile",
                "room",
            )
            .order_by("-updated_at")
        )

        has_filter = False
        if mode_filter in ("quick", "ranked", "friend", "four_player", "tournament"):
            rooms_qs = rooms_qs.filter(mode=mode_filter)
            matches_qs = matches_qs.filter(mode=mode_filter)
            has_filter = True
        if q:
            rooms_qs = rooms_qs.filter(
                Q(code__icontains=q)
                | Q(host__username__icontains=q)
                | Q(host__profile__display_name__icontains=q)
            )
            matches_qs = matches_qs.filter(
                Q(player1__profile__display_name__icontains=q)
                | Q(player2__profile__display_name__icontains=q)
                | Q(player3__profile__display_name__icontains=q)
                | Q(player4__profile__display_name__icontains=q)
            )
            has_filter = True

        open_rooms = list(rooms_qs[offset : offset + limit])
        live_matches = list(matches_qs[offset : offset + limit])
        open_rooms_total = (
            len(open_rooms) if (offset == 0 and len(open_rooms) < limit) else rooms_qs.count()
        )
        live_matches_total = (
            len(live_matches) if (offset == 0 and len(live_matches) < limit) else matches_qs.count()
        )

        # Reconcile visible public rooms so stale/empty rooms never linger in the lobby
        cleaned_rooms = [r for r in open_rooms if len(get_active_members(r)) > 0]

        in_game_ids = set()
        if not has_filter and offset == 0 and len(live_matches) < limit:
            active_matches_count = len(live_matches)
            for m in live_matches:
                for uid in m.get_player_ids():
                    in_game_ids.add(uid)
        else:
            playing_rows = list(
                GameMatch.objects.filter(status="playing").values_list(
                    "player1_id", "player2_id", "player3_id", "player4_id"
                )
            )
            active_matches_count = len(playing_rows)
            for p1, p2, p3, p4 in playing_rows:
                for uid in (p1, p2, p3, p4):
                    if uid:
                        in_game_ids.add(uid)

        players_searching = (
            MatchmakingTicket.objects.filter(status="searching")
            .values("user_id")
            .distinct()
            .count()
        )
        waiting_rooms_count = (
            open_rooms_total
            if not has_filter
            else GameRoom.objects.filter(status__in=["waiting", "ready"], is_public=True).count()
        )
        spectators_count = get_total_spectator_count()

        return Response(
            {
                "online_players": count_online_players(),
                "players_in_game": len(in_game_ids),
                "active_matches_count": active_matches_count,
                "waiting_rooms_count": waiting_rooms_count,
                "players_searching": players_searching,
                "spectators_count": spectators_count,
                "open_rooms_total": open_rooms_total,
                "live_matches_total": live_matches_total,
                "open_rooms": [serialize_room(r, request.user) for r in cleaned_rooms],
                "live_matches": [
                    {
                        "id": str(m.id),
                        "mode": m.mode,
                        "status": m.status,
                        "player_count": m.player_count,
                        "board_size": m.board_size,
                        "time_control_sec": m.time_control_sec,
                        "increment_sec": m.increment_sec,
                        "ply": m.state_json.get("ply", 0),
                        "spectator_count": get_match_spectator_count(str(m.id)),
                        "players": [
                            serialize_profile(get_or_create_profile(u)) for u in m.get_players()
                        ],
                        "created_at": m.created_at.isoformat(),
                        "updated_at": m.updated_at.isoformat(),
                    }
                    for m in live_matches
                ],
            }
        )


class RoomCreateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request):
        profile = get_or_create_profile(request.user)
        if profile.is_suspended and not request.user.is_superuser:
            return Response({"error": "Your account is currently suspended."}, status=status.HTTP_403_FORBIDDEN)
        profile.touch_online()

        mode = str(request.data.get("mode", "friend"))
        if mode not in ("friend", "quick", "ranked", "four_player"):
            return Response({"error": "Invalid room mode."}, status=status.HTTP_400_BAD_REQUEST)
        if mode == "ranked" and profile.is_guest:
            return Response(
                {"error": "Ranked rooms require a registered account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            player_count = int(request.data.get("player_count", 4 if mode == "four_player" else 2))
            default_walls = 5 if player_count == 4 else 10
            board_size = int(request.data.get("board_size", 9))
            walls_per_player = int(request.data.get("walls_per_player", default_walls))
            time_control_sec = int(request.data.get("time_control_sec", 300))
            increment_sec = int(request.data.get("increment_sec", 3))
        except (TypeError, ValueError):
            return Response({"error": "Invalid numeric room settings."}, status=status.HTTP_400_BAD_REQUEST)

        if player_count not in (2, 4):
            return Response({"error": "Player count must be 2 or 4."}, status=status.HTTP_400_BAD_REQUEST)
        if mode == "ranked" and player_count != 2:
            return Response({"error": "Ranked Arena is strictly 2-player."}, status=status.HTTP_400_BAD_REQUEST)
        if board_size not in (7, 9, 11):
            return Response({"error": "Board size must be 7, 9, or 11."}, status=status.HTTP_400_BAD_REQUEST)
        if not (2 <= walls_per_player <= 16):
            return Response({"error": "Walls per player must be between 2 and 16."}, status=status.HTTP_400_BAD_REQUEST)
        if not (0 <= time_control_sec <= 3600):
            return Response({"error": "Time control must be between 0 and 3600 seconds."}, status=status.HTTP_400_BAD_REQUEST)
        if not (0 <= increment_sec <= 60):
            return Response({"error": "Increment must be between 0 and 60 seconds."}, status=status.HTTP_400_BAD_REQUEST)

        is_public = bool(request.data.get("is_public", mode != "friend"))

        def _create():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                now = timezone.now()
                room = GameRoom.objects.create(
                    mode=mode,
                    status="waiting",
                    room_version=1,
                    player_count=player_count,
                    board_size=board_size,
                    walls_per_player=walls_per_player,
                    time_control_sec=time_control_sec,
                    increment_sec=increment_sec,
                    is_public=is_public,
                    host=request.user,
                )
                RoomParticipant.objects.create(
                    room=room,
                    user=request.user,
                    seat=0,
                    status="READY",
                    is_ready=True,
                    last_heartbeat_at=now,
                )
                return room

        room = run_with_sqlite_retry(_create)
        return Response({"room": serialize_room(room, request.user)}, status=status.HTTP_201_CREATED)


class RoomDetailView(APIView):
    throttle_scope = "poll"

    def get(self, request, code: str):
        acting_uid = request.user.id if request.user.is_authenticated else None
        if request.user.is_authenticated:
            get_or_create_profile(request.user).touch_online()

        # Fast read-only check first to avoid acquiring SQLite write locks on steady-state polls
        room = (
            GameRoom.objects.select_related("host__profile", "started_match")
            .filter(code=code.upper())
            .first()
        )
        if room is None:
            return Response({"error": "Room not found."}, status=status.HTTP_404_NOT_FOUND)

        active_members = get_active_members(room)
        room._active_members_cache = active_members

        needs_reconcile = False
        if not room.started_match_id and room.status in ACTIVE_ROOM_STATUSES:
            now = timezone.now()
            disconnect_cutoff = now - timedelta(seconds=_disconnect_sec())
            grace_cutoff = now - timedelta(seconds=_reconnect_grace_sec())
            all_ready = (
                len(active_members) == room.player_count
                and all(m.is_ready and m.status == "READY" for m in active_members)
            )
            if all_ready or (room.status == "ready" and not all_ready):
                needs_reconcile = True
            elif room.start_countdown_until and now >= room.start_countdown_until:
                needs_reconcile = True
            else:
                for m in active_members:
                    if acting_uid is not None and m.user_id == acting_uid:
                        target_status = "READY" if m.is_ready else "JOINED"
                        if m.status != target_status or (now - m.last_heartbeat_at).total_seconds() >= 2.0:
                            needs_reconcile = True
                            break
                    elif m.last_heartbeat_at < grace_cutoff or (
                        m.last_heartbeat_at < disconnect_cutoff and m.status != "TEMPORARILY_DISCONNECTED"
                    ):
                        needs_reconcile = True
                        break

        if needs_reconcile:
            def _reconcile():
                with transaction.atomic():
                    acquire_sqlite_write_lock()
                    try:
                        locked = GameRoom.objects.select_for_update().select_related("host__profile").get(
                            code=code.upper()
                        )
                    except GameRoom.DoesNotExist:
                        return None
                    reconcile_room_lifecycle(locked, acting_user_id=acting_uid)
                    return locked

            room = run_with_sqlite_retry(_reconcile)
            if room is None:
                return Response({"error": "Room not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response({"room": serialize_room(room, request.user)})


class RoomJoinView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, code: str):
        room, match, err, code_status = join_room_atomic(code, request.user)
        if err:
            return Response({"error": err}, status=code_status)
        payload = {"room": serialize_room(room, request.user)}
        if match:
            payload["match"] = serialize_match_state(match, request.user)
        return Response(payload)


class RoomLeaveView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, code: str):
        room, err, http_status = leave_room_atomic(code, request.user)
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"room": serialize_room(room, request.user)})


class RoomReadyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, code: str):
        ready_val = bool(request.data.get("is_ready", True))
        room, match, err, http_status = set_ready_atomic(code, request.user, ready_val)
        if err:
            return Response({"error": err}, status=http_status)
        payload = {"room": serialize_room(room, request.user)}
        if match:
            payload["match"] = serialize_match_state(match, request.user)
        return Response(payload)


class RoomHeartbeatView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def post(self, request, code: str):
        room, match, err, http_status = heartbeat_room_atomic(code, request.user)
        if err:
            return Response({"error": err}, status=http_status)
        payload = {"room": serialize_room(room, request.user)}
        if match:
            payload["match"] = serialize_match_state(match, request.user)
        return Response(payload)


class RoomStartView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, code: str):
        room, match, err, http_status = start_room_atomic(code, request.user)
        if err:
            payload = {"error": err}
            if room is not None:
                payload["room"] = serialize_room(room, request.user)
            return Response(payload, status=http_status)
        payload = {"room": serialize_room(room, request.user)}
        if match:
            payload["match"] = serialize_match_state(match, request.user)
        return Response(payload)


class MatchStateView(APIView):
    throttle_scope = "poll"

    def get(self, request, match_id):
        from .services import compute_live_clocks

        if request.user.is_authenticated:
            get_or_create_profile(request.user).touch_online()

        since_version = request.query_params.get("since_version")

        # Lock-free fast read path for steady-state polling
        match = (
            GameMatch.objects.select_related(
                "player1__profile",
                "player2__profile",
                "player3__profile",
                "player4__profile",
                "room",
            )
            .filter(id=match_id)
            .first()
        )
        if match is None:
            return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        clocks, timed_out_idx = compute_live_clocks(match)
        needs_rematch_check = (
            match.status == "finished"
            and match.rematch_requested_by_id is not None
            and not match.rematch_match_id
        )

        # Only acquire an atomic write lock when a timeout or rematch expiry actually needs committing
        if timed_out_idx is not None or needs_rematch_check:
            def _commit_lifecycle():
                with transaction.atomic():
                    try:
                        locked = (
                            GameMatch.objects.select_for_update()
                            .select_related(
                                "player1__profile",
                                "player2__profile",
                                "player3__profile",
                                "player4__profile",
                                "room",
                            )
                            .get(id=match_id)
                        )
                    except GameMatch.DoesNotExist:
                        return None
                    finalize_timeout_if_needed(locked)
                    if locked.status == "finished":
                        reconcile_rematch_expiry(locked)
                    return locked

            match = run_with_sqlite_retry(_commit_lifecycle)
            if match is None:
                return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)
            clocks, _ = compute_live_clocks(match)

        is_spectator = (
            not request.user.is_authenticated
            or match.seat_for_user(request.user.id) is None
        )
        if is_spectator and match.status == "playing":
            viewer_key = (
                f"u:{request.user.id}"
                if request.user.is_authenticated
                else f"ip:{request.META.get('REMOTE_ADDR', 'anon')}"
            )
            record_match_spectator(str(match.id), viewer_key)

        checksum = compute_match_checksum(match)

        since_reaction_seq = 0
        raw_since_seq = request.query_params.get("since_reaction_seq")
        if raw_since_seq is not None:
            try:
                since_reaction_seq = max(0, int(raw_since_seq))
            except ValueError:
                since_reaction_seq = 0

        if since_version is not None:
            try:
                if int(since_version) == match.state_version:
                    return Response(
                        {
                            "unchanged": True,
                            "state_version": match.state_version,
                            "state_checksum": checksum,
                            "spectator_count": get_match_spectator_count(str(match.id)),
                            "clocks_ms": clocks,
                            "reactions": get_match_reactions(str(match.id), since_reaction_seq),
                        }
                    )
            except ValueError:
                pass

        serialized = serialize_match_state(match, request.user)
        serialized["state_checksum"] = checksum
        serialized["spectator_count"] = get_match_spectator_count(str(match.id))
        return Response({"unchanged": False, "match": serialized})


class MatchMoveView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, match_id):
        get_or_create_profile(request.user).touch_online()
        action = request.data.get("action")
        expected_version = request.data.get("expected_version")
        client_action_id = request.data.get("client_action_id")

        if not isinstance(action, dict) or action.get("type") not in ("pawn", "wall"):
            return Response({"error": "Invalid move payload."}, status=status.HTTP_400_BAD_REQUEST)

        match, error_msg, http_code = apply_authoritative_move(
            match_id=match_id,
            user=request.user,
            action=action,
            expected_version=expected_version,
            client_action_id=client_action_id,
        )
        if error_msg:
            payload = {"error": error_msg}
            if match is not None:
                payload["match"] = serialize_match_state(match, request.user)
            return Response(payload, status=http_code)

        return Response({"match": serialize_match_state(match, request.user)})


class MatchResignView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, match_id):
        def _resign():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                try:
                    match = GameMatch.objects.select_for_update().get(id=match_id)
                except GameMatch.DoesNotExist:
                    return None, "Match not found.", status.HTTP_404_NOT_FOUND

                seat = match.seat_for_user(request.user.id)
                if seat is None:
                    return None, "Spectators cannot resign.", status.HTTP_403_FORBIDDEN
                if match.status != "playing":
                    return None, "Match is already finished.", status.HTTP_400_BAD_REQUEST

                engine_state = dict_to_engine_state(match.state_json)
                if engine_state.players[seat].eliminated:
                    return match, None, status.HTTP_200_OK

                next_engine = eliminate_player(engine_state, seat, "resignation")
                next_dict = engine_state_to_dict(next_engine, match.state_json["players"])
                now = timezone.now()

                match.state_json = next_dict
                match.current_player_index = next_engine.current_player_index
                match.state_version += 1

                if next_engine.status == "finished":
                    players = match.get_players()
                    match.status = "finished"
                    match.winner = (
                        players[next_engine.winner_id]
                        if next_engine.winner_id is not None
                        else None
                    )
                    match.win_reason = "resignation"
                    match.finished_at = now
                    match.last_turn_started_at = None
                    match.save()
                    process_elo_and_stats(match)
                else:
                    match.last_turn_started_at = now
                    match.save()

                return match, None, status.HTTP_200_OK

        match, err, http_status = run_with_sqlite_retry(_resign)
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"match": serialize_match_state(match, request.user)})


class MatchDrawView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, match_id):
        decision = str(request.data.get("decision", "offer"))

        def _draw():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                try:
                    match = GameMatch.objects.select_for_update().get(id=match_id)
                except GameMatch.DoesNotExist:
                    return None, "Match not found.", status.HTTP_404_NOT_FOUND

                if match.seat_for_user(request.user.id) is None:
                    return None, "Spectators cannot offer draws.", status.HTTP_403_FORBIDDEN
                if match.player_count != 2:
                    return None, "Draw offers are available in 2-player matches.", status.HTTP_400_BAD_REQUEST
                if match.status != "playing":
                    return None, "Match is already finished.", status.HTTP_400_BAD_REQUEST

                if decision == "decline":
                    match.draw_offered_by = None
                    match.state_version += 1
                    match.save(update_fields=["draw_offered_by", "state_version", "updated_at"])
                elif decision == "accept" or (
                    match.draw_offered_by_id is not None and match.draw_offered_by_id != request.user.id
                ):
                    state = dict(match.state_json)
                    state["status"] = "finished"
                    state["winnerId"] = None
                    state["winReason"] = "draw_agreement"
                    match.state_json = state
                    match.status = "finished"
                    match.winner = None
                    match.win_reason = "draw_agreement"
                    match.draw_offered_by = None
                    match.finished_at = timezone.now()
                    match.state_version += 1
                    match.save()
                    process_elo_and_stats(match)
                else:
                    match.draw_offered_by = request.user
                    match.state_version += 1
                    match.save(update_fields=["draw_offered_by", "state_version", "updated_at"])

                return match, None, status.HTTP_200_OK

        match, err, http_status = run_with_sqlite_retry(_draw)
        if err:
            return Response({"error": err}, status=http_status)
        return Response({"match": serialize_match_state(match, request.user)})


class MatchRematchView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "matchmaking"

    def post(self, request, match_id):
        get_or_create_profile(request.user).touch_online()
        raw_action = str(request.data.get("action", "")).strip().lower()
        if raw_action and raw_action not in ("request", "accept", "decline", "cancel"):
            return Response(
                {"error": "Invalid rematch action. Use request, accept, decline, or cancel."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        def _rematch():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                try:
                    match = GameMatch.objects.select_for_update().get(id=match_id)
                except GameMatch.DoesNotExist:
                    return None, "Match not found.", status.HTTP_404_NOT_FOUND

                if match.seat_for_user(request.user.id) is None:
                    return None, "Spectators cannot request rematches.", status.HTTP_403_FORBIDDEN
                if match.status != "finished":
                    return None, "Rematch is only available after the match ends.", status.HTTP_400_BAD_REQUEST
                if match.mode == "tournament":
                    return (
                        None,
                        "Tournament matches are finalized and cannot be rematched.",
                        status.HTTP_400_BAD_REQUEST,
                    )

                reconcile_rematch_expiry(match)

                if match.rematch_match_id:
                    rematch = GameMatch.objects.get(id=match.rematch_match_id)
                    return rematch, None, status.HTTP_200_OK

                now = timezone.now()
                pending = (
                    MatchRematchRequest.objects.select_for_update()
                    .filter(match=match, status="pending")
                    .first()
                )
                required_ids = set(match.get_player_ids())

                # Infer default action for backward-compatible empty-body POST:
                # if a pending request exists from someone else -> accept; otherwise -> request.
                action = raw_action
                if not action:
                    if pending and request.user.id not in (pending.accepted_user_ids or []):
                        action = "accept"
                    else:
                        action = "request"

                if action == "cancel":
                    if not pending:
                        return None, "No pending rematch request to cancel.", status.HTTP_404_NOT_FOUND
                    if pending.requested_by_id != request.user.id:
                        return None, "Only the requester can cancel a rematch request.", status.HTTP_403_FORBIDDEN
                    pending.status = "cancelled"
                    pending.save(update_fields=["status", "updated_at"])
                    match.rematch_requested_by = None
                    match.state_version += 1
                    match.save(update_fields=["rematch_requested_by", "state_version", "updated_at"])
                    return match, None, status.HTTP_200_OK

                if action == "decline":
                    if not pending:
                        return None, "No pending rematch request to decline.", status.HTTP_404_NOT_FOUND
                    if pending.requested_by_id == request.user.id:
                        return None, "Use cancel to withdraw your own rematch request.", status.HTTP_400_BAD_REQUEST
                    pending.status = "declined"
                    pending.declined_by = request.user
                    pending.save(update_fields=["status", "declined_by", "updated_at"])
                    match.rematch_requested_by = None
                    match.state_version += 1
                    match.save(update_fields=["rematch_requested_by", "state_version", "updated_at"])
                    return match, None, status.HTTP_200_OK

                if action == "request":
                    if pending:
                        if request.user.id in (pending.accepted_user_ids or []):
                            return (
                                match,
                                "A rematch request is already pending.",
                                status.HTTP_409_CONFLICT,
                            )
                        # Another player already requested -> fall through to accept cleanly
                        action = "accept"
                    else:
                        MatchRematchRequest.objects.create(
                            match=match,
                            requested_by=request.user,
                            status="pending",
                            accepted_user_ids=[request.user.id],
                            expires_at=now + timedelta(seconds=REMATCH_TIMEOUT_SEC),
                        )
                        match.rematch_requested_by = request.user
                        match.state_version += 1
                        match.save(update_fields=["rematch_requested_by", "state_version", "updated_at"])
                        return match, None, status.HTTP_200_OK

                # action == "accept"
                if not pending:
                    return None, "No active rematch request to accept.", status.HTTP_404_NOT_FOUND

                accepted = list(pending.accepted_user_ids or [])
                if request.user.id not in accepted:
                    accepted.append(request.user.id)
                    pending.accepted_user_ids = accepted

                if required_ids.issubset(set(accepted)):
                    players = match.get_players()
                    rotated = players[1:] + players[:1]
                    rematch = create_match_from_players_list(
                        players=rotated,
                        mode=match.mode,
                        board_size=match.board_size,
                        walls_per_player=match.walls_per_player,
                        time_control_sec=match.time_control_sec,
                        increment_sec=match.increment_sec,
                        room=match.room,
                    )
                    pending.status = "accepted"
                    pending.resulting_match = rematch
                    pending.save(update_fields=["status", "accepted_user_ids", "resulting_match", "updated_at"])
                    match.rematch_match_id = rematch.id
                    match.state_version += 1
                    match.save(update_fields=["rematch_match_id", "state_version", "updated_at"])
                    return rematch, None, status.HTTP_200_OK

                pending.save(update_fields=["accepted_user_ids", "updated_at"])
                match.state_version += 1
                match.save(update_fields=["state_version", "updated_at"])
                return match, None, status.HTTP_200_OK

        result_match, err, http_status = run_with_sqlite_retry(_rematch)
        if err:
            payload = {"error": err}
            if result_match is not None:
                payload["match"] = serialize_match_state(result_match, request.user)
            return Response(payload, status=http_status)
        return Response({"match": serialize_match_state(result_match, request.user)})


class MyMatchHistoryView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "poll"

    def get(self, request):
        matches = (
            GameMatch.objects.filter(
                Q(player1=request.user)
                | Q(player2=request.user)
                | Q(player3=request.user)
                | Q(player4=request.user)
            )
            .select_related(
                "player1__profile",
                "player2__profile",
                "player3__profile",
                "player4__profile",
            )
            .order_by("-created_at")[:20]
        )
        return Response(
            {
                "matches": [
                    {
                        "id": str(m.id),
                        "mode": m.mode,
                        "player_count": m.player_count,
                        "status": m.status,
                        "board_size": m.board_size,
                        "ply": m.state_json.get("ply", 0),
                        "win_reason": m.win_reason,
                        "winner_id": m.winner_id,
                        "players": [
                            serialize_profile(get_or_create_profile(u)) for u in m.get_players()
                        ],
                        "is_public_replay": m.is_public_replay,
                        "created_at": m.created_at.isoformat(),
                    }
                    for m in matches
                ]
            }
        )


class MatchReplayView(APIView):
    throttle_scope = "poll"

    def get(self, request, match_id):
        try:
            match = (
                GameMatch.objects.select_related(
                    "player1__profile",
                    "player2__profile",
                    "player3__profile",
                    "player4__profile",
                )
                .prefetch_related("moves")
                .get(id=match_id)
            )
        except GameMatch.DoesNotExist:
            return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if match.status != "finished":
            if match.mode == "ranked":
                return Response(
                    {"error": "Replay Studio and AI analysis are disabled during active ranked matches."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            return Response(
                {"error": "Replay Studio is available once the match finishes."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        is_participant = bool(
            request.user.is_authenticated and match.seat_for_user(request.user.id) is not None
        )
        if not match.is_public_replay and not is_participant:
            return Response(
                {"error": "This replay is private to match participants."},
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response({"replay": serialize_replay_bundle(match, request.user)})


class MatchReplayPrivacyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, match_id):
        try:
            match = GameMatch.objects.get(id=match_id)
        except GameMatch.DoesNotExist:
            return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        if match.seat_for_user(request.user.id) is None:
            return Response(
                {"error": "Only match participants can change replay privacy."},
                status=status.HTTP_403_FORBIDDEN,
            )

        is_public = bool(request.data.get("is_public_replay", True))
        match.is_public_replay = is_public
        match.save(update_fields=["is_public_replay", "updated_at"])
        return Response({"id": str(match.id), "is_public_replay": match.is_public_replay})


class MatchReactView(APIView):
    """Lock-free in-match tactical quick-emote & ambient emoji reaction endpoint."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, match_id):
        match = GameMatch.objects.filter(id=match_id).first()
        if match is None:
            return Response({"error": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        seat = match.seat_for_user(request.user.id)
        if seat is None:
            return Response({"error": "Spectators cannot send match reactions."}, status=status.HTTP_403_FORBIDDEN)

        emoji = str(request.data.get("emoji", "")).strip()
        label = str(request.data.get("label", "")).strip()
        if emoji not in ALLOWED_REACTION_EMOJIS:
            return Response({"error": "Unsupported reaction emoji."}, status=status.HTTP_400_BAD_REQUEST)
        if label not in ALLOWED_REACTION_LABELS:
            label = ""

        profile = get_or_create_profile(request.user)
        item = record_match_reaction(str(match.id), seat, profile.display_name, emoji, label)
        return Response({"reaction": item, "reactions": get_match_reactions(str(match.id))})


class BotMatchResultView(APIView):
    """Records a completed Ranked PathBot Gauntlet match (wins++ / losses-- up to 1550 bot cap + Clash RP)."""

    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request):
        import uuid as _uuid
        from apps.accounts.achievements import evaluate_match_achievements
        from apps.accounts.models import PlayerProfile, RatingHistory
        from apps.accounts.ranking import (
            BOT_ELO_CAP,
            apply_promax_rating_update,
            bot_opponent_rating,
        )

        profile_check = get_or_create_profile(request.user)
        if profile_check.is_guest:
            return Response(
                {"error": "Sign in with a registered account to earn Ranked PathBot Gauntlet points."},
                status=status.HTTP_403_FORBIDDEN,
            )

        result = str(request.data.get("result", "")).strip().lower()
        if result not in ("win", "loss", "draw"):
            return Response({"error": "Invalid result. Must be win, loss, or draw."}, status=status.HTTP_400_BAD_REQUEST)

        difficulty = str(request.data.get("difficulty", "medium")).strip().lower()
        if difficulty not in ("beginner", "casual", "intermediate", "advanced", "expert", "easy", "medium", "hard"):
            difficulty = "medium"
        personality = str(request.data.get("personality", "balanced")).strip().lower()
        if personality not in ("balanced", "sprinter", "architect", "tactician"):
            personality = "balanced"

        try:
            ply = max(0, min(400, int(request.data.get("ply", 0))))
            walls_remaining = max(0, min(16, int(request.data.get("walls_remaining", 0))))
        except (TypeError, ValueError):
            return Response({"error": "Invalid numeric match telemetry."}, status=status.HTTP_400_BAD_REQUEST)

        # Prevent instant-win farming while still deducting losses on early resigns
        if result == "win" and ply < 6:
            return Response(
                {"error": "Match too short to qualify for ranked Gauntlet points."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        client_key = str(request.data.get("match_client_id", "")).strip()[:80]
        if not client_key:
            client_key = f"{request.user.id}-{timezone.now().timestamp()}"
        deterministic_match_id = _uuid.uuid5(_uuid.NAMESPACE_URL, f"pathclash-bot:{request.user.id}:{client_key}")

        def _commit_bot_result():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                prof = PlayerProfile.objects.select_for_update().get(user=request.user)

                # Idempotency check
                existing = RatingHistory.objects.filter(
                    player=prof, match_id=deterministic_match_id
                ).first()
                if existing:
                    return {
                        "duplicate": True,
                        "rating_change": {
                            "rating_before": existing.rating_before,
                            "rating_after": existing.rating_after,
                            "delta": existing.delta,
                            "rp_delta": existing.rp_delta,
                            "mode": existing.mode,
                            "breakdown": existing.breakdown_json or {},
                        },
                        "profile": serialize_profile(prof, include_private=True),
                    }

                # Daily anti-spam cap: max 20 rated bot games per 24h
                day_ago = timezone.now() - timedelta(hours=24)
                recent_bot_games = RatingHistory.objects.filter(
                    player=prof, mode="bot_gauntlet", created_at__gte=day_ago
                ).count()
                allow_elo = recent_bot_games < 20

                if result == "win":
                    score = 1.0
                    prof.wins += 1
                elif result == "loss":
                    score = 0.0
                    prof.losses += 1
                else:
                    score = 0.5
                    prof.draws += 1

                opp_elo = bot_opponent_rating(difficulty, personality)
                outcome = apply_promax_rating_update(
                    prof,
                    match_id=deterministic_match_id,
                    opponent_rating=opp_elo,
                    score=score,
                    mode="bot_gauntlet",
                    ply=ply,
                    walls_remaining=walls_remaining,
                    allow_elo_change=allow_elo,
                    elo_ceiling=BOT_ELO_CAP,
                )
                prof.save()
                evaluate_match_achievements(prof, "bot_gauntlet", result == "win")

                return {
                    "duplicate": False,
                    "opponent_rating": opp_elo,
                    "rating_change": {
                        "rating_before": outcome.rating_before,
                        "rating_after": outcome.rating_after,
                        "delta": outcome.delta,
                        "rp_delta": outcome.rp_delta,
                        "mode": "bot_gauntlet",
                        "breakdown": outcome.breakdown,
                    },
                    "profile": serialize_profile(prof, include_private=True),
                }

        payload = run_with_sqlite_retry(_commit_bot_result)
        return Response(payload, status=status.HTTP_200_OK)
