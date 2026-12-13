from __future__ import annotations

import secrets
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone


def generate_room_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


ACTIVE_ROOM_STATUSES = ("waiting", "ready", "starting")
ACTIVE_MEMBER_STATUSES = ("JOINED", "READY", "TEMPORARILY_DISCONNECTED")


class GameRoom(models.Model):
    MODE_CHOICES = [
        ("quick", "Quick Play"),
        ("ranked", "Ranked Arena"),
        ("friend", "Play with Friends"),
        ("four_player", "Four-Player Arena"),
        ("tournament", "Tournament"),
    ]
    STATUS_CHOICES = [
        ("waiting", "WAITING"),
        ("ready", "READY"),
        ("starting", "STARTING"),
        ("started", "STARTED"),
        ("active", "Active"),
        ("finished", "Finished"),
        ("cancelled", "CANCELLED"),
        ("expired", "EXPIRED"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=8, unique=True, default=generate_room_code, db_index=True)
    mode = models.CharField(max_length=16, choices=MODE_CHOICES, default="friend", db_index=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="waiting", db_index=True)
    room_version = models.PositiveIntegerField(default=1)
    player_count = models.PositiveSmallIntegerField(default=2)
    board_size = models.PositiveSmallIntegerField(default=9)
    walls_per_player = models.PositiveSmallIntegerField(default=10)
    time_control_sec = models.PositiveIntegerField(default=300)
    increment_sec = models.PositiveSmallIntegerField(default=3)
    is_public = models.BooleanField(default=True, db_index=True)
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="hosted_rooms",
    )
    previous_host_name = models.CharField(max_length=40, blank=True, default="")
    host_migrated_at = models.DateTimeField(null=True, blank=True)
    start_countdown_until = models.DateTimeField(null=True, blank=True)
    started_match = models.OneToOneField(
        "GameMatch",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="source_room",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "is_public", "mode"]),
        ]

    def __str__(self) -> str:
        return f"Room {self.code} ({self.mode}/{self.player_count}P/{self.status})"


class RoomParticipant(models.Model):
    MEMBER_STATUS_CHOICES = [
        ("JOINED", "Joined"),
        ("READY", "Ready"),
        ("TEMPORARILY_DISCONNECTED", "Temporarily Disconnected"),
        ("LEFT", "Left"),
    ]

    room = models.ForeignKey(GameRoom, on_delete=models.CASCADE, related_name="participants")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="room_participations",
    )
    seat = models.PositiveSmallIntegerField(default=0)
    status = models.CharField(
        max_length=28, choices=MEMBER_STATUS_CHOICES, default="JOINED", db_index=True
    )
    is_ready = models.BooleanField(default=False)
    last_heartbeat_at = models.DateTimeField(default=timezone.now, db_index=True)
    joined_at = models.DateTimeField(auto_now_add=True)
    left_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["seat", "joined_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["room", "user"],
                condition=Q(status__in=["JOINED", "READY", "TEMPORARILY_DISCONNECTED"]),
                name="unique_active_user_per_room",
            ),
            models.UniqueConstraint(
                fields=["room", "seat"],
                condition=Q(status__in=["JOINED", "READY", "TEMPORARILY_DISCONNECTED"]),
                name="unique_active_seat_per_room",
            ),
        ]


class GameMatch(models.Model):
    STATUS_CHOICES = [
        ("playing", "Playing"),
        ("finished", "Finished"),
        ("abandoned", "Abandoned"),
        ("cancelled", "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room = models.ForeignKey(
        GameRoom,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matches",
    )
    mode = models.CharField(max_length=16, choices=GameRoom.MODE_CHOICES, default="quick", db_index=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="playing", db_index=True)
    player_count = models.PositiveSmallIntegerField(default=2)
    board_size = models.PositiveSmallIntegerField(default=9)
    walls_per_player = models.PositiveSmallIntegerField(default=10)
    time_control_sec = models.PositiveIntegerField(default=300)
    increment_sec = models.PositiveSmallIntegerField(default=3)

    player1 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_p1",
    )
    player2 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matches_as_p2",
    )
    player3 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matches_as_p3",
    )
    player4 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matches_as_p4",
    )

    current_player_index = models.PositiveSmallIntegerField(default=0)
    state_json = models.JSONField(default=dict)
    state_version = models.PositiveIntegerField(default=1, db_index=True)
    clocks_ms = models.JSONField(default=list)
    last_turn_started_at = models.DateTimeField(null=True, blank=True)

    winner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matches_won",
    )
    win_reason = models.CharField(max_length=32, null=True, blank=True)
    draw_offered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="draw_offers_sent",
    )
    rematch_requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rematch_requests_sent",
    )
    rematch_match_id = models.UUIDField(null=True, blank=True)
    rating_processed = models.BooleanField(default=False)
    is_public_replay = models.BooleanField(default=True, db_index=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-updated_at"]),
            models.Index(fields=["player1", "-created_at"]),
            models.Index(fields=["player2", "-created_at"]),
        ]

    def get_players(self) -> list:
        players = [self.player1, self.player2]
        if self.player_count == 4:
            if self.player3:
                players.append(self.player3)
            if self.player4:
                players.append(self.player4)
        return players

    def get_player_ids(self) -> list[int]:
        ids = [self.player1_id, self.player2_id]
        if self.player_count == 4:
            if self.player3_id:
                ids.append(self.player3_id)
            if self.player4_id:
                ids.append(self.player4_id)
        return ids

    def seat_for_user(self, user_id: int | None) -> int | None:
        if user_id is None:
            return None
        for idx, pid in enumerate(self.get_player_ids()):
            if pid == user_id:
                return idx
        return None


class GameMove(models.Model):
    ACTION_CHOICES = [
        ("pawn", "Pawn Move"),
        ("wall", "Wall Placement"),
    ]

    match = models.ForeignKey(GameMatch, on_delete=models.CASCADE, related_name="moves")
    ply = models.PositiveIntegerField()
    player = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    action_type = models.CharField(max_length=8, choices=ACTION_CHOICES)
    payload = models.JSONField(default=dict)
    notation = models.CharField(max_length=16)
    client_action_id = models.CharField(max_length=64, null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["ply"]
        constraints = [
            models.UniqueConstraint(fields=["match", "ply"], name="unique_ply_per_match"),
            models.UniqueConstraint(
                fields=["match", "client_action_id"],
                condition=Q(client_action_id__isnull=False),
                name="unique_client_action_per_match",
            ),
        ]


class MatchRematchRequest(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("accepted", "Accepted"),
        ("declined", "Declined"),
        ("cancelled", "Cancelled"),
        ("expired", "Expired"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    match = models.ForeignKey(GameMatch, on_delete=models.CASCADE, related_name="rematch_requests")
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="rematch_requests_created",
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    accepted_user_ids = models.JSONField(default=list)
    declined_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rematch_requests_declined",
    )
    resulting_match = models.OneToOneField(
        GameMatch,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="originating_rematch_request",
    )
    expires_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["match"],
                condition=Q(status="pending"),
                name="unique_pending_rematch_per_match",
            ),
        ]
