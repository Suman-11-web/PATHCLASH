from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.achievements import award_achievement
from apps.accounts.views import get_or_create_profile
from apps.games.engine import apply_move
from apps.games.services import (
    acquire_sqlite_write_lock,
    dict_to_engine_state,
    engine_state_to_dict,
    run_with_sqlite_retry,
)
from .models import PlayerPuzzleStats, Puzzle, PuzzleAttempt
from .seed import ensure_puzzles_seeded


def get_daily_puzzle() -> Puzzle:
    if Puzzle.objects.count() == 0:
        ensure_puzzles_seeded()
    today = timezone.now().date()
    explicit = Puzzle.objects.filter(daily_date=today).first()
    if explicit:
        return explicit
    puzzles = list(Puzzle.objects.all().order_by("order_index", "id"))
    idx = today.toordinal() % len(puzzles)
    return puzzles[idx]


def serialize_puzzle(puzzle: Puzzle, attempt: PuzzleAttempt | None = None, is_daily: bool = False) -> dict:
    return {
        "slug": puzzle.slug,
        "title": puzzle.title,
        "description": puzzle.description,
        "difficulty": puzzle.difficulty,
        "category": puzzle.category,
        "rating": puzzle.rating,
        "initial_state": puzzle.initial_state_json,
        "total_steps": len(puzzle.solution_moves),
        "hint": puzzle.hint,
        "explanation": puzzle.explanation,
        "is_daily": is_daily,
        "solved": bool(attempt and attempt.solved),
        "attempts_count": attempt.attempts_count if attempt else 0,
        "completed_at": attempt.completed_at.isoformat() if attempt and attempt.solved else None,
    }


def serialize_puzzle_stats(user) -> dict:
    if not user or not user.is_authenticated:
        return {
            "solved_count": 0,
            "daily_streak": 0,
            "best_streak": 0,
            "puzzle_rating": 1200,
        }
    stats = PlayerPuzzleStats.objects.filter(user=user).first()
    if not stats:
        return {
            "solved_count": 0,
            "daily_streak": 0,
            "best_streak": 0,
            "puzzle_rating": 1200,
        }
    return {
        "solved_count": stats.solved_count,
        "daily_streak": stats.daily_streak,
        "best_streak": stats.best_streak,
        "puzzle_rating": stats.puzzle_rating,
    }


class PuzzleListView(APIView):
    throttle_scope = "poll"

    def get(self, request):
        if Puzzle.objects.count() == 0:
            ensure_puzzles_seeded()

        difficulty = (request.query_params.get("difficulty") or "").strip().lower()
        category = (request.query_params.get("category") or "").strip().lower()

        qs = Puzzle.objects.all().order_by("order_index", "rating")
        if difficulty in ("beginner", "casual", "intermediate", "advanced", "expert"):
            qs = qs.filter(difficulty=difficulty)
        if category in ("best_move", "wall_tactics", "multi_move"):
            qs = qs.filter(category=category)

        attempts_map = {}
        if request.user.is_authenticated:
            for att in PuzzleAttempt.objects.filter(user=request.user):
                attempts_map[att.puzzle_id] = att

        daily = get_daily_puzzle()
        puzzles = [serialize_puzzle(p, attempts_map.get(p.id), is_daily=(p.id == daily.id)) for p in qs]

        return Response(
            {
                "puzzles": puzzles,
                "daily_slug": daily.slug,
                "stats": serialize_puzzle_stats(request.user),
            }
        )


class DailyPuzzleView(APIView):
    throttle_scope = "poll"

    def get(self, request):
        daily = get_daily_puzzle()
        attempt = None
        if request.user.is_authenticated:
            attempt = PuzzleAttempt.objects.filter(user=request.user, puzzle=daily).first()
        return Response(
            {
                "puzzle": serialize_puzzle(daily, attempt, is_daily=True),
                "stats": serialize_puzzle_stats(request.user),
            }
        )


class PuzzleDetailView(APIView):
    throttle_scope = "poll"

    def get(self, request, slug: str):
        if Puzzle.objects.count() == 0:
            ensure_puzzles_seeded()
        try:
            puzzle = Puzzle.objects.get(slug=slug)
        except Puzzle.DoesNotExist:
            return Response({"error": "Puzzle not found."}, status=status.HTTP_404_NOT_FOUND)
        daily = get_daily_puzzle()
        attempt = None
        if request.user.is_authenticated:
            attempt = PuzzleAttempt.objects.filter(user=request.user, puzzle=puzzle).first()
        return Response(
            {
                "puzzle": serialize_puzzle(puzzle, attempt, is_daily=(puzzle.id == daily.id)),
                "stats": serialize_puzzle_stats(request.user),
            }
        )


class PuzzleAttemptView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_scope = "moves"

    def post(self, request, slug: str):
        if Puzzle.objects.count() == 0:
            ensure_puzzles_seeded()
        try:
            puzzle = Puzzle.objects.get(slug=slug)
        except Puzzle.DoesNotExist:
            return Response({"error": "Puzzle not found."}, status=status.HTTP_404_NOT_FOUND)

        action = request.data.get("action")
        step_index = int(request.data.get("step_index", 0))
        used_hint = bool(request.data.get("used_hint", False))

        if not isinstance(action, dict) or action.get("type") not in ("pawn", "wall"):
            return Response({"error": "Invalid move payload."}, status=status.HTTP_400_BAD_REQUEST)

        if step_index < 0 or step_index >= len(puzzle.solution_moves):
            return Response({"error": "Invalid puzzle step index."}, status=status.HTTP_400_BAD_REQUEST)

        # Replay up to step_index to validate legality against the actual engine
        state = dict_to_engine_state(puzzle.initial_state_json)
        for i in range(step_index):
            state = apply_move(state, puzzle.solution_moves[i])
            if i < len(puzzle.opponent_replies) and state.status == "playing":
                state = apply_move(state, puzzle.opponent_replies[i])

        try:
            next_state = apply_move(state, action)
        except (ValueError, KeyError, TypeError) as exc:
            return Response({"error": str(exc), "correct": False}, status=status.HTTP_400_BAD_REQUEST)

        expected = puzzle.solution_moves[step_index]
        is_correct = action == expected

        daily = get_daily_puzzle()
        is_daily = puzzle.id == daily.id

        def _commit_attempt():
            with transaction.atomic():
                acquire_sqlite_write_lock()
                attempt, created = PuzzleAttempt.objects.get_or_create(
                    user=request.user,
                    puzzle=puzzle,
                    defaults={"solved": False, "used_hint": used_hint, "attempts_count": 1, "is_daily": is_daily},
                )
                if not created:
                    attempt.attempts_count += 1
                    if used_hint:
                        attempt.used_hint = True

                if not is_correct:
                    attempt.save()
                    return Response(
                        {
                            "correct": False,
                            "solved": False,
                            "message": "Legal move, but there is a stronger tactical continuation. Try again!",
                            "hint": puzzle.hint,
                            "stats": serialize_puzzle_stats(request.user),
                        }
                    )

                opponent_reply = None
                final_state = next_state
                completed_puzzle = step_index == len(puzzle.solution_moves) - 1

                if not completed_puzzle and step_index < len(puzzle.opponent_replies) and final_state.status == "playing":
                    opponent_reply = puzzle.opponent_replies[step_index]
                    final_state = apply_move(final_state, opponent_reply)

                if completed_puzzle:
                    was_already_solved = attempt.solved
                    attempt.solved = True
                    attempt.save()

                    stats, _ = PlayerPuzzleStats.objects.select_for_update().get_or_create(user=request.user)
                    if not was_already_solved:
                        stats.solved_count += 1
                        delta = 18 if not used_hint else 8
                        if puzzle.rating > stats.puzzle_rating:
                            delta += 6
                        stats.puzzle_rating += delta

                    today = timezone.now().date()
                    if is_daily and stats.last_daily_date != today:
                        if stats.last_daily_date == today - timedelta(days=1):
                            stats.daily_streak += 1
                        else:
                            stats.daily_streak = 1
                        stats.best_streak = max(stats.best_streak, stats.daily_streak)
                        stats.last_daily_date = today

                    stats.save()

                    profile = get_or_create_profile(request.user)
                    if not was_already_solved and not profile.is_guest:
                        profile.clash_rp += 25 if is_daily else 15
                        profile.save(update_fields=["clash_rp"])
                    award_achievement(profile, "first_puzzle")
                    if stats.daily_streak >= 3:
                        award_achievement(profile, "puzzle_streak_3")
                else:
                    attempt.save()

                return Response(
                    {
                        "correct": True,
                        "solved": completed_puzzle,
                        "next_step_index": step_index + 1,
                        "opponent_reply": opponent_reply,
                        "state": engine_state_to_dict(final_state, puzzle.initial_state_json["players"]),
                        "explanation": puzzle.explanation if completed_puzzle else None,
                        "stats": serialize_puzzle_stats(request.user),
                    }
                )

        return run_with_sqlite_retry(_commit_attempt)
