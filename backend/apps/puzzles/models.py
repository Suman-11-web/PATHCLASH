from __future__ import annotations

from django.conf import settings
from django.db import models


class Puzzle(models.Model):
    DIFFICULTY_CHOICES = [
        ("beginner", "Beginner"),
        ("casual", "Casual"),
        ("intermediate", "Intermediate"),
        ("advanced", "Advanced"),
        ("expert", "Expert"),
    ]
    CATEGORY_CHOICES = [
        ("best_move", "Find the Best Move"),
        ("wall_tactics", "Wall Placement"),
        ("multi_move", "Multi-Move Tactics"),
    ]

    slug = models.SlugField(max_length=64, unique=True)
    title = models.CharField(max_length=120)
    description = models.TextField()
    difficulty = models.CharField(max_length=16, choices=DIFFICULTY_CHOICES, db_index=True)
    category = models.CharField(max_length=24, choices=CATEGORY_CHOICES, db_index=True)
    rating = models.IntegerField(default=1200)
    initial_state_json = models.JSONField(default=dict)
    solution_moves = models.JSONField(default=list)
    opponent_replies = models.JSONField(default=list)
    hint = models.TextField()
    explanation = models.TextField()
    daily_date = models.DateField(null=True, blank=True, db_index=True)
    order_index = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["order_index", "rating"]

    def __str__(self) -> str:
        return f"{self.title} ({self.difficulty})"


class PuzzleAttempt(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="puzzle_attempts",
    )
    puzzle = models.ForeignKey(Puzzle, on_delete=models.CASCADE, related_name="attempts")
    solved = models.BooleanField(default=False)
    used_hint = models.BooleanField(default=False)
    attempts_count = models.PositiveIntegerField(default=1)
    is_daily = models.BooleanField(default=False)
    completed_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-completed_at"]
        constraints = [
            models.UniqueConstraint(fields=["user", "puzzle"], name="unique_user_puzzle_attempt"),
        ]


class PlayerPuzzleStats(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="puzzle_stats",
    )
    solved_count = models.PositiveIntegerField(default=0)
    daily_streak = models.PositiveIntegerField(default=0)
    best_streak = models.PositiveIntegerField(default=0)
    last_daily_date = models.DateField(null=True, blank=True)
    puzzle_rating = models.IntegerField(default=1200)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"PuzzleStats({self.user.username}: {self.solved_count} solved, streak {self.daily_streak})"
