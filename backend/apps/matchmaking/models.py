from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from apps.games.models import GameMatch


class MatchmakingTicket(models.Model):
    MODE_CHOICES = [
        ("quick", "Quick Play"),
        ("ranked", "Ranked Arena"),
        ("four_player", "Four-Player Arena"),
    ]
    STATUS_CHOICES = [
        ("searching", "Searching"),
        ("matched", "Matched"),
        ("cancelled", "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="matchmaking_tickets",
    )
    mode = models.CharField(max_length=16, choices=MODE_CHOICES, default="quick", db_index=True)
    player_count = models.PositiveSmallIntegerField(default=2)
    time_control_sec = models.PositiveIntegerField(default=300)
    increment_sec = models.PositiveSmallIntegerField(default=3)
    rating_snapshot = models.IntegerField(default=1200)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="searching", db_index=True)
    matched_match = models.ForeignKey(
        GameMatch,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="matchmaking_tickets",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["status", "mode", "player_count", "time_control_sec", "increment_sec"]),
        ]
