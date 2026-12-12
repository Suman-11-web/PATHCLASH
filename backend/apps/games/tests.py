"""Comprehensive Django automated test suite for PathClash Phase 2 backend."""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import PlayerProfile, RatingHistory
from apps.games.models import GameMatch
from apps.games.services import process_elo_and_stats

User = get_user_model()


class PathClashMultiplayerAPITest(TestCase):
    def setUp(self) -> None:
        self.client_a = APIClient()
        self.client_b = APIClient()
        self.client_spec = APIClient()

    def _register(self, client: APIClient, username: str, password: str = "StrongPass123!") -> dict:
        res = client.post(
            "/api/auth/register/",
            {"username": username, "password": password, "display_name": username},
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return res.data

    def test_auth_and_guest_ranked_restriction(self) -> None:
        reg = self._register(self.client_a, "alice_chess")
        self.assertEqual(reg["profile"]["elo_rating"], 1200)
        self.assertFalse(reg["profile"]["is_guest"])

        # Guest account
        guest_res = self.client_b.post("/api/auth/guest/", {"display_name": "GuestOne"}, format="json")
        self.assertEqual(guest_res.status_code, 201)
        self.assertTrue(guest_res.data["profile"]["is_guest"])
        self.client_b.credentials(HTTP_AUTHORIZATION=f"Token {guest_res.data['token']}")

        # Guest cannot queue for Ranked Arena
        ranked_attempt = self.client_b.post(
            "/api/matchmaking/queue/", {"mode": "ranked", "time_control_sec": 300, "increment_sec": 3}, format="json"
        )
        self.assertEqual(ranked_attempt.status_code, 403)

    def test_private_room_moves_adaptive_polling_spectator_and_rematch(self) -> None:
        self._register(self.client_a, "player_one")
        self._register(self.client_b, "player_two")
        self._register(self.client_spec, "spectator_guy")

        # 1. Create private friend room
        create_res = self.client_a.post(
            "/api/games/rooms/",
            {"mode": "friend", "board_size": 9, "walls_per_player": 10, "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        self.assertEqual(create_res.status_code, 201)
        code = create_res.data["room"]["code"]
        self.assertEqual(len(code), 6)

        # 2. Player B joins and marks ready -> match starts automatically (Player A was already ready as host)
        join_res = self.client_b.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(join_res.status_code, 200)
        ready_res = self.client_b.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        self.assertEqual(ready_res.status_code, 200)
        match_id = ready_res.data["match"]["id"]
        v1 = ready_res.data["match"]["state_version"]

        # 3. Adaptive polling: unchanged when since_version == v1
        poll_same = self.client_a.get(f"/api/games/matches/{match_id}/state/?since_version={v1}")
        self.assertEqual(poll_same.status_code, 200)
        self.assertTrue(poll_same.data["unchanged"])
        self.assertEqual(poll_same.data["state_version"], v1)

        # 4. Spectator can read state, cannot submit moves
        spec_state = self.client_spec.get(f"/api/games/matches/{match_id}/state/")
        self.assertEqual(spec_state.status_code, 200)
        self.assertTrue(spec_state.data["match"]["is_spectator"])
        spec_move = self.client_spec.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 7, "col": 4}}, "expected_version": v1},
            format="json",
        )
        self.assertEqual(spec_move.status_code, 403)

        # 5. Player B cannot move out of turn
        wrong_turn = self.client_b.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 1, "col": 4}}, "expected_version": v1},
            format="json",
        )
        self.assertEqual(wrong_turn.status_code, 409)

        # 6. Player A illegal pawn jump (2 squares without opponent) rejected
        illegal_move = self.client_a.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 5, "col": 4}}, "expected_version": v1},
            format="json",
        )
        self.assertEqual(illegal_move.status_code, 400)

        # 7. Player A makes legal move -> version increments
        m1 = self.client_a.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 7, "col": 4}}, "expected_version": v1},
            format="json",
        )
        self.assertEqual(m1.status_code, 200)
        v2 = m1.data["match"]["state_version"]
        self.assertEqual(v2, v1 + 1)

        # 8. Duplicate / stale version submission rejected with 409
        dup_move = self.client_b.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 1, "col": 4}}, "expected_version": v1},
            format="json",
        )
        self.assertEqual(dup_move.status_code, 409)

        # 9. Adaptive poll with old version returns full updated state
        poll_updated = self.client_b.get(f"/api/games/matches/{match_id}/state/?since_version={v1}")
        self.assertFalse(poll_updated.data["unchanged"])
        self.assertEqual(poll_updated.data["match"]["state"]["ply"], 1)

        # 10. Draw offer & accept
        offer_res = self.client_a.post(f"/api/games/matches/{match_id}/draw/", {"decision": "offer"}, format="json")
        self.assertEqual(offer_res.status_code, 200)
        self.assertEqual(offer_res.data["match"]["draw_offered_by_seat"], 0)

        accept_res = self.client_b.post(f"/api/games/matches/{match_id}/draw/", {"decision": "accept"}, format="json")
        self.assertEqual(accept_res.status_code, 200)
        self.assertEqual(accept_res.data["match"]["status"], "finished")
        self.assertEqual(accept_res.data["match"]["win_reason"], "draw_agreement")

        # 11. Rematch handshake swaps seats and creates new match
        r1 = self.client_a.post(f"/api/games/matches/{match_id}/rematch/", {}, format="json")
        self.assertEqual(r1.status_code, 200)
        self.assertIsNone(r1.data["match"]["rematch_match_id"])

        r2 = self.client_b.post(f"/api/games/matches/{match_id}/rematch/", {}, format="json")
        self.assertEqual(r2.status_code, 200)
        rematch_id = r2.data["match"]["id"]
        self.assertNotEqual(rematch_id, match_id)
        self.assertEqual(r2.data["match"]["players"][0]["username"], "player_two")

    def test_ranked_matchmaking_elo_and_idempotency(self) -> None:
        self._register(self.client_a, "ranked_alpha")
        self._register(self.client_b, "ranked_beta")

        t1 = self.client_a.post(
            "/api/matchmaking/queue/", {"mode": "ranked", "time_control_sec": 300, "increment_sec": 3}, format="json"
        )
        self.assertEqual(t1.status_code, 201)
        self.assertEqual(t1.data["ticket"]["status"], "searching")

        t2 = self.client_b.post(
            "/api/matchmaking/queue/", {"mode": "ranked", "time_control_sec": 300, "increment_sec": 3}, format="json"
        )
        self.assertEqual(t2.status_code, 201)
        self.assertEqual(t2.data["ticket"]["status"], "matched")
        match_id = t2.data["ticket"]["match_id"]

        # Player B resigns -> Player A wins and Elo updates
        resign = self.client_b.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        self.assertEqual(resign.status_code, 200)

        p1 = PlayerProfile.objects.get(user__username="ranked_alpha")
        p2 = PlayerProfile.objects.get(user__username="ranked_beta")
        self.assertEqual(p1.elo_rating, 1216)
        self.assertEqual(p2.elo_rating, 1184)
        self.assertEqual(RatingHistory.objects.filter(match_id=match_id).count(), 2)

        # Calling Elo processor again must be strictly idempotent
        match = GameMatch.objects.get(id=match_id)
        process_elo_and_stats(match)
        p1.refresh_from_db()
        self.assertEqual(p1.elo_rating, 1216)

    def test_server_clock_timeout_and_online_counts(self) -> None:
        self._register(self.client_a, "clock_one")
        self._register(self.client_b, "clock_two")

        t1 = self.client_a.post(
            "/api/matchmaking/queue/", {"mode": "quick", "time_control_sec": 60, "increment_sec": 0}, format="json"
        )
        t2 = self.client_b.post(
            "/api/matchmaking/queue/", {"mode": "quick", "time_control_sec": 60, "increment_sec": 0}, format="json"
        )
        match_id = t2.data["ticket"]["match_id"]

        # Player A makes first move so clock starts for Player B
        self.client_a.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 7, "col": 4}}},
            format="json",
        )

        # Simulate 65 seconds elapsed on server clock
        match = GameMatch.objects.get(id=match_id)
        match.last_turn_started_at = timezone.now() - timedelta(seconds=65)
        match.save(update_fields=["last_turn_started_at"])

        poll = self.client_a.get(f"/api/games/matches/{match_id}/state/")
        self.assertEqual(poll.data["match"]["status"], "finished")
        self.assertEqual(poll.data["match"]["win_reason"], "timeout")
        self.assertEqual(poll.data["match"]["winner_seat"], 0)

        # Lobby reports real online player count (>= 2)
        lobby = self.client_a.get("/api/games/lobby/")
        self.assertEqual(lobby.status_code, 200)
        self.assertGreaterEqual(lobby.data["online_players"], 2)
