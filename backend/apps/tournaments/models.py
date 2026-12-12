from __future__ import annotations

import secrets
import uuid

from django.conf import settings
from django.db import models

from apps.games.models import GameMatch


def generate_invite_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


class Tournament(models.Model):
    FORMAT_CHOICES = [
        ("single_elimination", "Single Elimination"),
        ("round_robin", "Round Robin"),
    ]
    VISIBILITY_CHOICES = [
        ("public", "Public"),
        ("private", "Private"),
    ]
    STATUS_CHOICES = [
        ("registration", "Registration Open"),
        ("active", "In Progress"),
        ("finished", "Completed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, default="")
    format = models.CharField(max_length=24, choices=FORMAT_CHOICES, default="single_elimination")
    visibility = models.CharField(max_length=16, choices=VISIBILITY_CHOICES, default="public", db_index=True)
    invite_code = models.CharField(max_length=8, unique=True, default=generate_invite_code, db_index=True)
    season_label = models.CharField(max_length=48, default="Season 1 — 2026", db_index=True)

    max_participants = models.PositiveSmallIntegerField(default=8)
    board_size = models.PositiveSmallIntegerField(default=9)
    walls_per_player = models.PositiveSmallIntegerField(default=10)
    time_control_sec = models.PositiveIntegerField(default=300)
    increment_sec = models.PositiveSmallIntegerField(default=3)

    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="registration", db_index=True)
    current_round = models.PositiveSmallIntegerField(default=0)
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="hosted_tournaments",
    )
    winner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tournaments_won",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "visibility", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.title} ({self.format}/{self.status})"


class TournamentParticipant(models.Model):
    tournament = models.ForeignKey(Tournament, on_delete=models.CASCADE, related_name="participants")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tournament_entries",
    )
    seed = models.PositiveSmallIntegerField(default=0)
    points = models.FloatField(default=0.0)
    wins = models.PositiveIntegerField(default=0)
    draws = models.PositiveIntegerField(default=0)
    losses = models.PositiveIntegerField(default=0)
    eliminated = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-points", "-wins", "seed", "joined_at"]
        constraints = [
            models.UniqueConstraint(fields=["tournament", "user"], name="unique_user_per_tournament"),
        ]


class TournamentMatch(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("active", "Active"),
        ("bye", "Bye"),
        ("finished", "Finished"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    tournament = models.ForeignKey(Tournament, on_delete=models.CASCADE, related_name="matches")
    round_number = models.PositiveSmallIntegerField(default=1)
    bracket_slot = models.PositiveSmallIntegerField(default=0)
    player1 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tournament_matches_p1",
    )
    player2 = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tournament_matches_p2",
    )
    game_match = models.OneToOneField(
        GameMatch,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tournament_match",
    )
    winner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tournament_matches_won",
    )
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending")
    result_processed = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["round_number", "bracket_slot"]
        constraints = [
            models.UniqueConstraint(
                fields=["tournament", "round_number", "bracket_slot"],
                name="unique_slot_per_tournament_round",
            ),
        ]
