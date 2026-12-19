from __future__ import annotations

import secrets
import uuid
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def get_rating_division(elo: int) -> dict:
    if elo >= 1900:
        return {"id": "grandmaster", "label": "Grandmaster", "color": "#F43F5E"}
    if elo >= 1700:
        return {"id": "diamond", "label": "Diamond", "color": "#8B5CF6"}
    if elo >= 1500:
        return {"id": "platinum", "label": "Platinum", "color": "#22D3EE"}
    if elo >= 1300:
        return {"id": "gold", "label": "Gold", "color": "#F59E0B"}
    if elo >= 1100:
        return {"id": "silver", "label": "Silver", "color": "#94A3B8"}
    return {"id": "bronze", "label": "Bronze", "color": "#CD7F32"}


class PlayerProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    display_name = models.CharField(max_length=40)
    normalized_email = models.EmailField(max_length=254, unique=True, null=True, blank=True)
    is_guest = models.BooleanField(default=False, db_index=True)
    avatar_color = models.CharField(max_length=16, default="#8B5CF6")
    elo_rating = models.IntegerField(default=1200, db_index=True)
    peak_rating = models.IntegerField(default=1200)
    clash_rp = models.PositiveIntegerField(default=0, db_index=True)
    current_streak = models.IntegerField(default=0)
    best_win_streak = models.PositiveIntegerField(default=0)
    rated_games_played = models.PositiveIntegerField(default=0)
    demotion_shield_games = models.PositiveSmallIntegerField(default=0)
    last_daily_win_date = models.DateField(null=True, blank=True)
    recent_form = models.JSONField(default=list, blank=True)
    previous_rank = models.PositiveIntegerField(null=True, blank=True)
    wins = models.PositiveIntegerField(default=0)
    losses = models.PositiveIntegerField(default=0)
    draws = models.PositiveIntegerField(default=0)
    # Moderation & Privacy controls
    is_suspended = models.BooleanField(default=False, db_index=True)
    suspension_reason = models.CharField(max_length=240, blank=True, default="")
    profile_public = models.BooleanField(default=True)
    allow_friend_requests = models.BooleanField(default=True)
    show_online_status = models.BooleanField(default=True)
    default_public_replays = models.BooleanField(default=True)
    last_seen = models.DateTimeField(default=timezone.now, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["-elo_rating", "is_guest"]),
            models.Index(fields=["-clash_rp", "is_guest"]),
            models.Index(fields=["last_seen"]),
        ]

    def touch_online(self, *, force: bool = False) -> None:
        now = timezone.now()
        throttle_sec = getattr(settings, "PATHCLASH_PRESENCE_WRITE_THROTTLE_SEC", 20)
        if (
            not force
            and self.last_seen is not None
            and (now - self.last_seen).total_seconds() < throttle_sec
        ):
            return
        self.last_seen = now
        self.save(update_fields=["last_seen"])

    def __str__(self) -> str:
        return f"{self.display_name} ({self.elo_rating})"


class RatingHistory(models.Model):
    player = models.ForeignKey(
        PlayerProfile,
        on_delete=models.CASCADE,
        related_name="rating_history",
    )
    match_id = models.UUIDField(db_index=True)
    mode = models.CharField(max_length=24, default="ranked", db_index=True)
    rating_before = models.IntegerField()
    rating_after = models.IntegerField()
    delta = models.IntegerField()
    rp_delta = models.IntegerField(default=0)
    breakdown_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["player", "match_id"],
                name="unique_rating_history_per_player_match",
            )
        ]


class Achievement(models.Model):
    code = models.CharField(max_length=48, unique=True)
    title = models.CharField(max_length=80)
    description = models.CharField(max_length=200)
    category = models.CharField(max_length=32, default="general")
    icon = models.CharField(max_length=32, default="trophy")

    def __str__(self) -> str:
        return self.title


class PlayerAchievement(models.Model):
    player = models.ForeignKey(
        PlayerProfile,
        on_delete=models.CASCADE,
        related_name="achievements",
    )
    achievement = models.ForeignKey(
        Achievement,
        on_delete=models.CASCADE,
        related_name="awards",
    )
    unlocked_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-unlocked_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["player", "achievement"],
                name="unique_achievement_per_player",
            )
        ]


class Season(models.Model):
    code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=80)
    description = models.CharField(max_length=240, blank=True, default="")
    is_active = models.BooleanField(default=False, db_index=True)
    starts_at = models.DateTimeField(default=timezone.now)
    ends_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_active", "-starts_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class PlayerBlock(models.Model):
    blocker = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_initiated",
    )
    blocked = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="blocks_received",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["blocker", "blocked"],
                name="unique_player_block",
            )
        ]


class PlayerReport(models.Model):
    CATEGORY_CHOICES = [
        ("cheating", "Suspected Engine / Fair-Play Violation"),
        ("stalling", "Intentional Stalling / Timeout Abuse"),
        ("harassment", "Harassment / Unsporting Behavior"),
        ("inappropriate_name", "Inappropriate Username"),
        ("other", "Other"),
    ]
    STATUS_CHOICES = [
        ("open", "Open"),
        ("reviewing", "Reviewing"),
        ("resolved", "Resolved"),
        ("dismissed", "Dismissed"),
    ]

    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_filed",
    )
    reported_player = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reports_against",
    )
    match_id = models.UUIDField(null=True, blank=True, db_index=True)
    category = models.CharField(max_length=32, choices=CATEGORY_CHOICES, default="other")
    details = models.TextField(max_length=1000, blank=True, default="")
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="open", db_index=True)
    resolution_note = models.CharField(max_length=300, blank=True, default="")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reports_reviewed",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]


class PasswordResetToken(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
    )
    token = models.CharField(max_length=64, unique=True, db_index=True)
    used = models.BooleanField(default=False)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def issue_for(cls, user) -> "PasswordResetToken":
        cls.objects.filter(user=user, used=False).update(used=True)
        return cls.objects.create(
            user=user,
            token=secrets.token_urlsafe(32),
            expires_at=timezone.now() + timedelta(minutes=30),
        )

    def is_valid(self) -> bool:
        return not self.used and timezone.now() <= self.expires_at


class Friendship(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("accepted", "Accepted"),
        ("declined", "Declined"),
    ]

    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_sent",
    )
    addressee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="friendships_received",
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["requester", "addressee"],
                name="unique_friendship_direction",
            )
        ]


class DirectChallenge(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("accepted", "Accepted"),
        ("declined", "Declined"),
        ("cancelled", "Cancelled"),
        ("expired", "Expired"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    challenger = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="challenges_sent",
    )
    challenged = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="challenges_received",
    )
    board_size = models.PositiveSmallIntegerField(default=9)
    walls_per_player = models.PositiveSmallIntegerField(default=10)
    time_control_sec = models.PositiveIntegerField(default=180)
    increment_sec = models.PositiveSmallIntegerField(default=2)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    match_id = models.UUIDField(null=True, blank=True, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
