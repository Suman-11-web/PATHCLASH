"""Authoritative Room State Machine, Membership Lifecycle, Host Migration & Atomic Auto-Start."""

from __future__ import annotations

from datetime import timedelta
from typing import Optional, Tuple

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone

from apps.accounts.views import get_or_create_profile
from .models import (
    ACTIVE_MEMBER_STATUSES,
    ACTIVE_ROOM_STATUSES,
    GameMatch,
    GameRoom,
    RoomParticipant,
)
from .services import (
    acquire_sqlite_write_lock,
    create_match_from_players_list,
    run_with_sqlite_retry,
)


def _disconnect_sec() -> int:
    return int(getattr(settings, "PATHCLASH_ROOM_DISCONNECT_SEC", 12))


def _reconnect_grace_sec() -> int:
    return int(getattr(settings, "PATHCLASH_ROOM_RECONNECT_GRACE_SEC", 35))


def _start_countdown_sec() -> int:
    return int(getattr(settings, "PATHCLASH_ROOM_START_COUNTDOWN_SEC", 0))


def get_active_members(room: GameRoom) -> list[RoomParticipant]:
    cached = getattr(room, "_active_members_cache", None)
    if cached is not None:
        return list(cached)
    return list(
        RoomParticipant.objects.filter(room=room, status__in=ACTIVE_MEMBER_STATUSES)
        .select_related("user__profile")
        .order_by("seat", "joined_at")
    )


def _ensure_valid_host_or_close(
    room: GameRoom,
    *,
    close_status: str = "cancelled",
    previous_host_name: str = "",
) -> bool:
    """Guarantees every active room has a valid active host, or closes it if empty.

    Returns True if the room was modified.
    """
    if room.status not in ACTIVE_ROOM_STATUSES:
        return False

    active = list(
        RoomParticipant.objects.filter(room=room, status__in=ACTIVE_MEMBER_STATUSES)
        .select_related("user")
        .order_by("joined_at", "id")
    )
    now = timezone.now()

    if not active:
        room.status = close_status
        room.start_countdown_until = None
        room.room_version += 1
        room.save(update_fields=["status", "start_countdown_until", "room_version", "updated_at"])
        return True

    active_user_ids = {m.user_id for m in active}
    if room.host_id in active_user_ids:
        return False

    # Prefer longest-present connected member; fall back to longest-present active member
    connected = [m for m in active if m.status in ("JOINED", "READY")]
    new_host_member = connected[0] if connected else active[0]

    old_name = previous_host_name
    if not old_name:
        try:
            old_name = get_or_create_profile(room.host).display_name
        except Exception:
            old_name = getattr(room.host, "username", "Host")

    room.host = new_host_member.user
    room.previous_host_name = old_name[:40]
    room.host_migrated_at = now
    room.room_version += 1
    room.save(
        update_fields=[
            "host",
            "previous_host_name",
            "host_migrated_at",
            "room_version",
            "updated_at",
        ]
    )
    return True


def reconcile_room_lifecycle(room: GameRoom, *, acting_user_id: Optional[int] = None) -> Optional[GameMatch]:
    """Reconciles member heartbeats, grace expirations, host migration, and countdown auto-start.

    MUST be called inside an atomic transaction holding the room lock.
    """
    if room.started_match_id:
        return room.started_match

    if room.status not in ACTIVE_ROOM_STATUSES:
        return None

    now = timezone.now()
    disconnect_cutoff = now - timedelta(seconds=_disconnect_sec())
    grace_cutoff = now - timedelta(seconds=_reconnect_grace_sec())
    changed = False

    members = list(
        RoomParticipant.objects.filter(room=room, status__in=ACTIVE_MEMBER_STATUSES)
        .select_related("user")
        .order_by("seat", "joined_at")
    )

    for m in members:
        if acting_user_id is not None and m.user_id == acting_user_id:
            target_status = "READY" if m.is_ready else "JOINED"
            if m.status != target_status or (now - m.last_heartbeat_at).total_seconds() >= 2.0:
                m.status = target_status
                m.last_heartbeat_at = now
                m.save(update_fields=["status", "last_heartbeat_at"])
            continue

        if m.last_heartbeat_at < grace_cutoff:
            m.status = "LEFT"
            m.is_ready = False
            m.left_at = now
            m.save(update_fields=["status", "is_ready", "left_at"])
            changed = True
        elif m.last_heartbeat_at < disconnect_cutoff and m.status != "TEMPORARILY_DISCONNECTED":
            m.status = "TEMPORARILY_DISCONNECTED"
            m.save(update_fields=["status"])
            changed = True

    if changed:
        room.room_version += 1
        room.save(update_fields=["room_version", "updated_at"])
        _ensure_valid_host_or_close(room, close_status="expired")
        if room.status not in ACTIVE_ROOM_STATUSES:
            return None

    # Check if readiness state or countdown triggers atomic match start
    return _evaluate_readiness_and_start(room)


def _evaluate_readiness_and_start(room: GameRoom) -> Optional[GameMatch]:
    """Evaluates WAITING <-> READY <-> STARTING -> STARTED transitions atomically."""
    if room.started_match_id:
        return room.started_match

    if room.status not in ("waiting", "ready"):
        return None

    active = get_active_members(room)
    all_ready = (
        len(active) == room.player_count
        and all(m.is_ready and m.status == "READY" for m in active)
    )
    now = timezone.now()

    if not all_ready:
        if room.status == "ready" or room.start_countdown_until is not None:
            room.status = "waiting"
            room.start_countdown_until = None
            room.room_version += 1
            room.save(update_fields=["status", "start_countdown_until", "room_version", "updated_at"])
        return None

    countdown_sec = _start_countdown_sec()
    if countdown_sec > 0:
        if room.start_countdown_until is None:
            room.status = "ready"
            room.start_countdown_until = now + timedelta(seconds=countdown_sec)
            room.room_version += 1
            room.save(update_fields=["status", "start_countdown_until", "room_version", "updated_at"])
            return None
        if now < room.start_countdown_until:
            return None

    # Atomically claim the STARTING transition so at most 1 worker can ever create the match
    claimed = GameRoom.objects.filter(
        id=room.id,
        status__in=["waiting", "ready"],
        started_match__isnull=True,
    ).update(
        status="starting",
        room_version=F("room_version") + 1,
        updated_at=now,
    )
    if claimed == 0:
        room.refresh_from_db()
        return room.started_match

    room.refresh_from_db()
    # Re-snapshot active participants in seat order inside the claimed lock
    snapshot = get_active_members(room)
    if len(snapshot) != room.player_count or not all(m.is_ready and m.status == "READY" for m in snapshot):
        room.status = "waiting"
        room.start_countdown_until = None
        room.room_version += 1
        room.save(update_fields=["status", "start_countdown_until", "room_version", "updated_at"])
        return None

    match = create_match_from_players_list(
        players=[m.user for m in snapshot],
        mode=room.mode,
        board_size=room.board_size,
        walls_per_player=room.walls_per_player,
        time_control_sec=room.time_control_sec,
        increment_sec=room.increment_sec,
        room=room,
    )
    room.started_match = match
    room.status = "started"
    room.start_countdown_until = None
    room.room_version += 1
    room.save(
        update_fields=["started_match", "status", "start_countdown_until", "room_version", "updated_at"]
    )
    return match


def join_room_atomic(code: str, user) -> Tuple[Optional[GameRoom], Optional[GameMatch], Optional[str], int]:
    from apps.accounts.models import PlayerBlock

    profile = get_or_create_profile(user)
    if profile.is_suspended and not user.is_superuser:
        return None, None, "Your account is currently suspended.", 403
    profile.touch_online()

    def _op():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                room = GameRoom.objects.select_for_update().get(code=code.upper())
            except GameRoom.DoesNotExist:
                return None, None, "Room not found.", 404

            if room.mode == "ranked" and profile.is_guest:
                return None, None, "Ranked rooms require a registered account.", 403

            # First reconcile stale/disconnected members so vacated seats are freed
            match = reconcile_room_lifecycle(room, acting_user_id=user.id)
            if match:
                return room, match, None, 200

            existing = RoomParticipant.objects.filter(
                room=room, user=user, status__in=ACTIVE_MEMBER_STATUSES
            ).first()
            if existing:
                existing.last_heartbeat_at = timezone.now()
                if existing.status == "TEMPORARILY_DISCONNECTED":
                    existing.status = "READY" if existing.is_ready else "JOINED"
                existing.save(update_fields=["status", "last_heartbeat_at"])
                return room, room.started_match, None, 200

            if room.status not in ("waiting", "ready"):
                return None, None, "Room is no longer accepting players.", 409

            active = get_active_members(room)
            existing_user_ids = [m.user_id for m in active]
            if PlayerBlock.objects.filter(
                Q(blocker=user, blocked_id__in=existing_user_ids)
                | Q(blocker_id__in=existing_user_ids, blocked=user)
            ).exists():
                return None, None, "Cannot join this room due to player block settings.", 403

            taken_seats = {m.seat for m in active}
            if len(taken_seats) >= room.player_count:
                return None, None, "Room is already full.", 409

            next_seat = next(s for s in range(room.player_count) if s not in taken_seats)
            try:
                RoomParticipant.objects.create(
                    room=room,
                    user=user,
                    seat=next_seat,
                    status="JOINED",
                    is_ready=False,
                    last_heartbeat_at=timezone.now(),
                )
            except IntegrityError:
                return None, None, "Concurrent room join conflict; please retry.", 409

            room.room_version += 1
            room.save(update_fields=["room_version", "updated_at"])
            return room, None, None, 200

    return run_with_sqlite_retry(_op)


def leave_room_atomic(code: str, user) -> Tuple[Optional[GameRoom], Optional[str], int]:
    """Explicit Leave Room: immediately marks member LEFT, migrates host or closes empty room."""

    def _op():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                room = GameRoom.objects.select_for_update().get(code=code.upper())
            except GameRoom.DoesNotExist:
                return None, "Room not found.", 404

            # If match already started, do not disrupt the committed match
            if room.started_match_id or room.status in ("started", "active", "finished"):
                return room, None, 200

            member = RoomParticipant.objects.filter(
                room=room, user=user, status__in=ACTIVE_MEMBER_STATUSES
            ).first()
            if not member:
                return room, None, 200

            now = timezone.now()
            was_host = room.host_id == user.id
            leaving_name = get_or_create_profile(user).display_name

            member.status = "LEFT"
            member.is_ready = False
            member.left_at = now
            member.save(update_fields=["status", "is_ready", "left_at"])

            # Cancel any pending start countdown since roster changed
            room.start_countdown_until = None
            if room.status == "ready":
                room.status = "waiting"
            room.room_version += 1
            room.save(update_fields=["status", "start_countdown_until", "room_version", "updated_at"])

            if was_host:
                _ensure_valid_host_or_close(
                    room,
                    close_status="cancelled",
                    previous_host_name=leaving_name,
                )
            else:
                _ensure_valid_host_or_close(room, close_status="cancelled")

            return room, None, 200

    return run_with_sqlite_retry(_op)


def set_ready_atomic(
    code: str, user, ready_val: bool
) -> Tuple[Optional[GameRoom], Optional[GameMatch], Optional[str], int]:
    get_or_create_profile(user).touch_online()

    def _op():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                room = GameRoom.objects.select_for_update().get(code=code.upper())
            except GameRoom.DoesNotExist:
                return None, None, "Room not found.", 404

            if room.started_match_id:
                return room, room.started_match, None, 200

            if room.status not in ("waiting", "ready"):
                return None, None, "Room is not accepting ready updates.", 409

            participant = RoomParticipant.objects.filter(
                room=room, user=user, status__in=ACTIVE_MEMBER_STATUSES
            ).first()
            if not participant:
                return None, None, "You are not an active member of this room.", 403

            now = timezone.now()
            participant.is_ready = ready_val
            participant.status = "READY" if ready_val else "JOINED"
            participant.last_heartbeat_at = now
            participant.save(update_fields=["is_ready", "status", "last_heartbeat_at"])

            room.room_version += 1
            room.save(update_fields=["room_version", "updated_at"])

            match = reconcile_room_lifecycle(room, acting_user_id=user.id)
            return room, match, None, 200

    return run_with_sqlite_retry(_op)


def heartbeat_room_atomic(
    code: str, user
) -> Tuple[Optional[GameRoom], Optional[GameMatch], Optional[str], int]:
    get_or_create_profile(user).touch_online()

    def _op():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                room = GameRoom.objects.select_for_update().get(code=code.upper())
            except GameRoom.DoesNotExist:
                return None, None, "Room not found.", 404

            match = reconcile_room_lifecycle(room, acting_user_id=user.id)
            return room, match, None, 200

    return run_with_sqlite_retry(_op)


def start_room_atomic(
    code: str, user
) -> Tuple[Optional[GameRoom], Optional[GameMatch], Optional[str], int]:
    """Explicit start endpoint — idempotent, atomic, and only succeeds if all active players are ready."""
    get_or_create_profile(user).touch_online()

    def _op():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                room = GameRoom.objects.select_for_update().get(code=code.upper())
            except GameRoom.DoesNotExist:
                return None, None, "Room not found.", 404

            if room.started_match_id:
                return room, room.started_match, None, 200

            is_member = RoomParticipant.objects.filter(
                room=room, user=user, status__in=ACTIVE_MEMBER_STATUSES
            ).exists()
            if not is_member:
                return None, None, "Only active room members can start the match.", 403

            match = reconcile_room_lifecycle(room, acting_user_id=user.id)
            if not match:
                return room, None, "All seats must be filled and marked ready to start.", 409
            return room, match, None, 200

    return run_with_sqlite_retry(_op)
