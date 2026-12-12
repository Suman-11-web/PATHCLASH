from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


def get_rating_division(elo: int) -> dict:
    if elo >= 1800:
        return {"id": "grandmaster", "label": "Grandmaster", "color": "#F59E0B"}
    if elo >= 1600:
        return {"id": "diamond", "label": "Diamond", "color": "#22D3EE"}
    if elo >= 1400:
        return {"id": "platinum", "label": "Platinum", "color": "#A78BFA"}
    if elo >= 1250:
        return {"id": "gold", "label": "Gold", "color": "#FACC15"}
    if elo >= 1100:
        return {"id": "silver", "label": "Silver", "color": "#CBD5E1"}
    return {"id": "bronze", "label": "Bronze", "color": "#D97706"}


class PlayerProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )
    display_name = models.CharField(max_length=40)
    is_guest = models.BooleanField(default=False, db_index=True)
    avatar_color = models.CharField(max_length=16, default="#8B5CF6")
    elo_rating = models.IntegerField(default=1200, db_index=True)
    peak_rating = models.IntegerField(default=1200)
    wins = models.PositiveIntegerField(default=0)
    losses = models.PositiveIntegerField(default=0)
    draws = models.PositiveIntegerField(default=0)
    last_seen = models.DateTimeField(default=timezone.now, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["-elo_rating", "is_guest"]),
            models.Index(fields=["last_seen"]),
        ]

    def touch_online(self) -> None:
        self.last_seen = timezone.now()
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
    rating_before = models.IntegerField()
    rating_after = models.IntegerField()
    delta = models.IntegerField()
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
