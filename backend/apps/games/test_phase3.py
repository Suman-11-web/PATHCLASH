from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.accounts.models import PlayerProfile, RatingHistory
from apps.games.engine import apply_move
from apps.games.services import create_match_from_players, dict_to_engine_state

User = get_user_model()


class Phase3ReplayProfileLeaderboardTests(TestCase):
    def setUp(self) -> None:
        self.u1 = User.objects.create_user(username="nova_alpha", password="Password123!")
        self.u2 = User.objects.create_user(username="cypher_beta", password="Password123!")
        self.u3 = User.objects.create_user(username="observer_gamma", password="Password123!")

        PlayerProfile.objects.create(user=self.u1, display_name="Nova Alpha", is_guest=False, elo_rating=1320, peak_rating=1320)
        PlayerProfile.objects.create(user=self.u2, display_name="Cypher Beta", is_guest=False, elo_rating=1280, peak_rating=1280)
        PlayerProfile.objects.create(user=self.u3, display_name="Observer Gamma", is_guest=False, elo_rating=1150, peak_rating=1150)

        self.c1 = APIClient()
        self.c1.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.u1).key}")
        self.c2 = APIClient()
        self.c2.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.u2).key}")
        self.c3 = APIClient()
        self.c3.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=self.u3).key}")

    def test_replay_consistency_privacy_and_ranked_active_block(self) -> None:
        match = create_match_from_players(self.u1, self.u2, mode="ranked")

        # Active ranked match must block replay/analysis access
        res_active = self.c1.get(f"/api/games/matches/{match.id}/replay/")
        self.assertEqual(res_active.status_code, 403)

        # Play 2 moves then resign
        r1 = self.c1.post(
            f"/api/games/matches/{match.id}/move/",
            {"action": {"type": "pawn", "to": {"row": 7, "col": 4}}, "expected_version": 1},
            format="json",
        )
        self.assertEqual(r1.status_code, 200)
        r2 = self.c2.post(
            f"/api/games/matches/{match.id}/move/",
            {"action": {"type": "wall", "wall": {"row": 6, "col": 4, "orientation": "H"}}, "expected_version": 2},
            format="json",
        )
        self.assertEqual(r2.status_code, 200)

        resign = self.c2.post(f"/api/games/matches/{match.id}/resign/")
        self.assertEqual(resign.status_code, 200)

        # Public replay works for non-participant and replays deterministically
        rep_pub = self.c3.get(f"/api/games/matches/{match.id}/replay/")
        self.assertEqual(rep_pub.status_code, 200)
        bundle = rep_pub.data["replay"]
        self.assertEqual(bundle["total_plies"], 2)

        state = dict_to_engine_state(bundle["initial_state"])
        for mv in bundle["moves"]:
            state = apply_move(state, mv["action"])
        self.assertEqual(state.ply, 2)
        self.assertEqual(state.players[0].position.row, 7)
        self.assertEqual(len(state.walls), 1)

        # Toggle replay private -> non-participant gets 403, participant still gets 200
        priv = self.c1.post(
            f"/api/games/matches/{match.id}/replay-privacy/",
            {"is_public_replay": False},
            format="json",
        )
        self.assertEqual(priv.status_code, 200)
        self.assertFalse(priv.data["is_public_replay"])

        rep_blocked = self.c3.get(f"/api/games/matches/{match.id}/replay/")
        self.assertEqual(rep_blocked.status_code, 403)
        rep_owner = self.c1.get(f"/api/games/matches/{match.id}/replay/")
        self.assertEqual(rep_owner.status_code, 200)

    def test_player_profile_stats_rating_history_and_leaderboards(self) -> None:
        match = create_match_from_players(self.u1, self.u2, mode="ranked")
        self.c2.post(f"/api/games/matches/{match.id}/resign/")

        # Profile API
        prof = self.c1.get("/api/auth/players/nova_alpha/?mode=ranked&result=win")
        self.assertEqual(prof.status_code, 200)
        data = prof.data
        self.assertEqual(data["profile"]["wins"], 1)
        self.assertEqual(data["profile"]["division"]["label"], "Gold")
        self.assertEqual(len(data["rating_history"]), 1)
        self.assertEqual(data["mode_stats"]["ranked"]["wins"], 1)
        self.assertEqual(len(data["recent_matches"]), 1)
        self.assertTrue(any(a["code"] == "first_win" and a["unlocked"] for a in data["achievements"]))
        self.assertEqual(RatingHistory.objects.filter(match_id=match.id).count(), 2)

        # Leaderboards: global, weekly, monthly + search
        lb_global = self.c1.get("/api/auth/leaderboard/?period=global")
        self.assertEqual(lb_global.status_code, 200)
        self.assertEqual(lb_global.data["players"][0]["username"], "nova_alpha")

        lb_weekly = self.c1.get("/api/auth/leaderboard/?period=weekly&q=nova")
        self.assertEqual(lb_weekly.status_code, 200)
        self.assertEqual(len(lb_weekly.data["players"]), 1)
        self.assertEqual(lb_weekly.data["players"][0]["username"], "nova_alpha")

        lb_monthly = self.c1.get("/api/auth/leaderboard/?period=monthly")
        self.assertEqual(lb_monthly.status_code, 200)
        self.assertGreaterEqual(len(lb_monthly.data["players"]), 2)
