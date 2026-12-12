from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.accounts.models import PlayerAchievement, PlayerProfile
from .models import PlayerPuzzleStats, Puzzle
from .seed import CURATED_PUZZLES, ensure_puzzles_seeded, validate_puzzle_definition

User = get_user_model()


class PuzzleSystemTests(TestCase):
    def setUp(self) -> None:
        ensure_puzzles_seeded()
        self.user = User.objects.create_user(username="tactician", password="Password123!")
        PlayerProfile.objects.create(user=self.user, display_name="Tactician", is_guest=False)
        token = Token.objects.create(user=self.user)
        self.client = APIClient()
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def test_all_curated_puzzles_validate_against_game_engine(self) -> None:
        self.assertGreaterEqual(len(CURATED_PUZZLES), 8)
        for item in CURATED_PUZZLES:
            validate_puzzle_definition(item)

    def test_single_move_puzzle_and_hint_and_achievement(self) -> None:
        # Wrong legal move should return correct=False with hint
        res_wrong = self.client.post(
            "/api/puzzles/sprint-finish/attempt/",
            {"action": {"type": "pawn", "to": {"row": 1, "col": 3}}, "step_index": 0},
            format="json",
        )
        self.assertEqual(res_wrong.status_code, 200)
        self.assertFalse(res_wrong.data["correct"])
        self.assertIn("hint", res_wrong.data)

        # Illegal move should return 400
        res_illegal = self.client.post(
            "/api/puzzles/sprint-finish/attempt/",
            {"action": {"type": "pawn", "to": {"row": 0, "col": 0}}, "step_index": 0},
            format="json",
        )
        self.assertEqual(res_illegal.status_code, 400)

        # Winning move should solve and update stats + achievement
        res_win = self.client.post(
            "/api/puzzles/sprint-finish/attempt/",
            {"action": {"type": "pawn", "to": {"row": 0, "col": 4}}, "step_index": 0},
            format="json",
        )
        self.assertEqual(res_win.status_code, 200)
        self.assertTrue(res_win.data["correct"])
        self.assertTrue(res_win.data["solved"])
        self.assertEqual(res_win.data["stats"]["solved_count"], 1)
        self.assertGreater(res_win.data["stats"]["puzzle_rating"], 1200)
        self.assertTrue(
            PlayerAchievement.objects.filter(player__user=self.user, achievement__code="first_puzzle").exists()
        )

    def test_multi_move_puzzle_and_daily_streak(self) -> None:
        puzzle = Puzzle.objects.get(slug="fork-the-gate")
        for idx, move in enumerate(puzzle.solution_moves):
            res = self.client.post(
                f"/api/puzzles/{puzzle.slug}/attempt/",
                {"action": move, "step_index": idx},
                format="json",
            )
            self.assertEqual(res.status_code, 200)
            self.assertTrue(res.data["correct"])
            if idx < len(puzzle.solution_moves) - 1:
                self.assertFalse(res.data["solved"])
                self.assertIsNotNone(res.data["opponent_reply"])
            else:
                self.assertTrue(res.data["solved"])

        # Daily puzzle streak check
        daily_res = self.client.get("/api/puzzles/daily/")
        self.assertEqual(daily_res.status_code, 200)
        daily_slug = daily_res.data["puzzle"]["slug"]
        daily_obj = Puzzle.objects.get(slug=daily_slug)
        for idx, move in enumerate(daily_obj.solution_moves):
            res = self.client.post(
                f"/api/puzzles/{daily_slug}/attempt/",
                {"action": move, "step_index": idx},
                format="json",
            )
            self.assertEqual(res.status_code, 200)
        stats = PlayerPuzzleStats.objects.get(user=self.user)
        self.assertGreaterEqual(stats.daily_streak, 1)
        self.assertGreaterEqual(stats.best_streak, 1)
