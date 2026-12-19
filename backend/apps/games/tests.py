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
            {
                "username": username,
                "email": f"{username}@example.com",
                "password": password,
                "display_name": username,
            },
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
        # Placement K=64 (+32 base) + Daily First-Win (+5) = 1237; loser loses -32 = 1168
        self.assertEqual(p1.elo_rating, 1237)
        self.assertEqual(p2.elo_rating, 1168)
        self.assertGreater(p1.clash_rp, 0)
        self.assertGreater(p2.clash_rp, 0)
        self.assertEqual(RatingHistory.objects.filter(match_id=match_id).count(), 2)

        # Calling Elo processor again must be strictly idempotent
        match = GameMatch.objects.get(id=match_id)
        process_elo_and_stats(match)
        p1.refresh_from_db()
        self.assertEqual(p1.elo_rating, 1237)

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


class RoomLifecycleAndIdempotencyTest(TestCase):
    """Tests for 4P/2P room state machine, host migration, disconnect grace, auto-start, and move idempotency."""

    def _guest(self, name: str) -> tuple[APIClient, dict]:
        c = APIClient()
        res = c.post("/api/auth/guest/", {"display_name": name}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        c.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return c, res.data["profile"]

    def test_four_player_host_leaves_migrates_host_and_auto_starts_without_original_owner(self) -> None:
        c_host, p_host = self._guest("OrigHost")
        c_m1, p_m1 = self._guest("MobilePlayer")
        c_p2, _ = self._guest("JoinerTwo")
        c_p3, _ = self._guest("JoinerThree")
        c_p4, _ = self._guest("JoinerFour")

        # 1. Host creates 4P room
        r = c_host.post(
            "/api/games/rooms/",
            {"mode": "four_player", "player_count": 4, "board_size": 9, "walls_per_player": 5},
            format="json",
        )
        self.assertEqual(r.status_code, 201)
        code = r.data["room"]["code"]
        self.assertEqual(r.data["room"]["occupied_seats"], 1)
        self.assertEqual(r.data["room"]["host_id"], p_host["id"])

        # 2. Mobile player joins (2/4)
        j1 = c_m1.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(j1.status_code, 200)
        self.assertEqual(j1.data["room"]["occupied_seats"], 2)

        # 3. Original host explicitly leaves -> occupancy drops to 1/4, host migrates to MobilePlayer
        leave = c_host.post(f"/api/games/rooms/{code}/leave/", {}, format="json")
        self.assertEqual(leave.status_code, 200)
        self.assertEqual(leave.data["room"]["occupied_seats"], 1)
        self.assertEqual(leave.data["room"]["host_id"], p_m1["id"])
        self.assertEqual(leave.data["room"]["previous_host_name"], "OrigHost")
        self.assertIsNotNone(leave.data["room"]["host_migrated_at"])

        # Mobile polls room -> sees 1/4 and itself as host
        poll_m1 = c_m1.get(f"/api/games/rooms/{code}/")
        self.assertEqual(poll_m1.status_code, 200)
        self.assertEqual(poll_m1.data["room"]["occupied_seats"], 1)
        self.assertTrue(poll_m1.data["room"]["viewer_is_host"])

        # 4. Three new players join (total 4/4) and all 4 mark ready -> auto-starts ONE match
        for client in (c_p2, c_p3, c_p4):
            jr = client.post(f"/api/games/rooms/{code}/join/", {}, format="json")
            self.assertEqual(jr.status_code, 200)

        # Full room rejects a 5th player
        c_extra, _ = self._guest("ExtraFifth")
        full_res = c_extra.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(full_res.status_code, 409)

        # All 4 mark ready
        for client in (c_m1, c_p2, c_p3):
            rr = client.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
            self.assertEqual(rr.status_code, 200)
            self.assertIsNone(rr.data["room"]["active_match_id"])

        last_ready = c_p4.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        self.assertEqual(last_ready.status_code, 200)
        self.assertEqual(last_ready.data["room"]["room_state"], "STARTED")
        match_id = last_ready.data["match"]["id"]
        self.assertIsNotNone(match_id)

        # Repeated start request returns the exact same match idempotently
        repeat_start = c_m1.post(f"/api/games/rooms/{code}/start/", {}, format="json")
        self.assertEqual(repeat_start.status_code, 200)
        self.assertEqual(repeat_start.data["match"]["id"], match_id)
        self.assertEqual(GameMatch.objects.filter(room__code=code).count(), 1)

        # Every participant polling the room receives the same active_match_id
        for client in (c_m1, c_p2, c_p3, c_p4):
            pr = client.get(f"/api/games/rooms/{code}/")
            self.assertEqual(pr.data["room"]["active_match_id"], match_id)

    def test_last_member_leaving_closes_room_and_disconnect_grace_migrates_host(self) -> None:
        from apps.games.models import RoomParticipant

        c1, _ = self._guest("SoloHost")
        r = c1.post("/api/games/rooms/", {"mode": "friend", "player_count": 2}, format="json")
        code = r.data["room"]["code"]

        leave = c1.post(f"/api/games/rooms/{code}/leave/", {}, format="json")
        self.assertEqual(leave.status_code, 200)
        self.assertEqual(leave.data["room"]["room_state"], "CANCELLED")
        self.assertEqual(leave.data["room"]["occupied_seats"], 0)

        c2, _ = self._guest("LateJoiner")
        j = c2.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(j.status_code, 409)

        # Disconnect grace expiration migrates host
        c_a, p_a = self._guest("DisconnectingHost")
        c_b, p_b = self._guest("StayingGuest")
        r2 = c_a.post("/api/games/rooms/", {"mode": "friend", "player_count": 2}, format="json")
        code2 = r2.data["room"]["code"]
        c_b.post(f"/api/games/rooms/{code2}/join/", {}, format="json")

        # Age host's heartbeat past reconnect grace window (45s ago)
        RoomParticipant.objects.filter(room__code=code2, user_id=p_a["id"]).update(
            last_heartbeat_at=timezone.now() - timedelta(seconds=45)
        )
        poll_b = c_b.get(f"/api/games/rooms/{code2}/")
        self.assertEqual(poll_b.status_code, 200)
        self.assertEqual(poll_b.data["room"]["occupied_seats"], 1)
        self.assertEqual(poll_b.data["room"]["host_id"], p_b["id"])

    def test_idempotent_move_submission_and_active_session_recovery(self) -> None:
        c1, _ = self._guest("IdemOne")
        c2, _ = self._guest("IdemTwo")

        r = c1.post("/api/games/rooms/", {"mode": "friend", "player_count": 2}, format="json")
        code = r.data["room"]["code"]
        c2.post(f"/api/games/rooms/{code}/join/", {}, format="json")

        # Active session returns the waiting room before start
        sess = c1.get("/api/games/active-session/")
        self.assertEqual(sess.status_code, 200)
        self.assertEqual(sess.data["active_room"]["code"], code)

        ready = c2.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        match_id = ready.data["match"]["id"]
        v1 = ready.data["match"]["state_version"]

        # Active session returns the live match after start
        sess2 = c1.get("/api/games/active-session/")
        self.assertEqual(sess2.data["active_match_id"], match_id)

        # Submit wall placement with client_action_id -> retry same client_action_id returns 200 without double deduction
        action_id = "act-wall-001-uuid"
        move1 = c1.post(
            f"/api/games/matches/{match_id}/move/",
            {
                "action": {"type": "wall", "wall": {"row": 3, "col": 3, "orientation": "H"}},
                "expected_version": v1,
                "client_action_id": action_id,
            },
            format="json",
        )
        self.assertEqual(move1.status_code, 200)
        self.assertEqual(move1.data["match"]["state"]["ply"], 1)
        self.assertEqual(move1.data["match"]["state"]["players"][0]["wallsRemaining"], 9)

        # Exact retry of already-committed move -> 200 OK, ply stays 1, wallsRemaining stays 9
        move1_retry = c1.post(
            f"/api/games/matches/{match_id}/move/",
            {
                "action": {"type": "wall", "wall": {"row": 3, "col": 3, "orientation": "H"}},
                "expected_version": v1,
                "client_action_id": action_id,
            },
            format="json",
        )
        self.assertEqual(move1_retry.status_code, 200)
        self.assertEqual(move1_retry.data["match"]["state"]["ply"], 1)
        self.assertEqual(move1_retry.data["match"]["state"]["players"][0]["wallsRemaining"], 9)


class PostMatchAndRematchLifecycleTest(TestCase):
    """Comprehensive tests for Section 23 post-match stats, rematch lifecycle, 4P rematch, and tournament rules."""

    def _register(self, username: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post(
            "/api/auth/register/",
            {
                "username": username,
                "email": f"{username}@example.com",
                "password": "StrongPass123!",
                "display_name": username,
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def _guest(self, name: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post("/api/auth/guest/", {"display_name": name}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def _start_2p_friend_match(self, c1: APIClient, c2: APIClient) -> str:
        r = c1.post(
            "/api/games/rooms/",
            {"mode": "friend", "board_size": 9, "walls_per_player": 10, "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        code = r.data["room"]["code"]
        c2.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        ready = c2.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        return ready.data["match"]["id"]

    def test_2p_rematch_request_duplicate_cancel_decline_expiry_and_atomic_accept(self) -> None:
        from apps.games.models import MatchRematchRequest

        c1, p1 = self._guest("RematchAlpha")
        c2, p2 = self._guest("RematchBeta")
        match_id = self._start_2p_friend_match(c1, c2)

        # Place one wall then resign so barricades_used & duration_sec are populated
        c1.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "wall", "wall": {"row": 3, "col": 3, "orientation": "H"}}},
            format="json",
        )
        resign = c2.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        self.assertEqual(resign.status_code, 200)
        self.assertEqual(resign.data["match"]["status"], "finished")
        self.assertEqual(resign.data["match"]["barricades_used"], [1, 0])
        self.assertIsNotNone(resign.data["match"]["finished_at"])
        self.assertGreaterEqual(resign.data["match"]["duration_sec"], 0)
        self.assertIsNone(resign.data["match"]["rating_changes"])

        # 1. Request rematch
        req1 = c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        self.assertEqual(req1.status_code, 200)
        self.assertEqual(req1.data["match"]["rematch"]["status"], "pending")
        self.assertEqual(req1.data["match"]["rematch"]["requested_by_seat"], 0)
        self.assertEqual(req1.data["match"]["rematch"]["accepted_seats"], [0])

        # 2. Duplicate request by same player rejected with 409
        dup = c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        self.assertEqual(dup.status_code, 409)

        # 3. Requester cancels pending rematch
        cancel = c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "cancel"}, format="json")
        self.assertEqual(cancel.status_code, 200)
        self.assertEqual(cancel.data["match"]["rematch"]["status"], "cancelled")

        # 4. New request -> opponent declines
        c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        decline = c2.post(f"/api/games/matches/{match_id}/rematch/", {"action": "decline"}, format="json")
        self.assertEqual(decline.status_code, 200)
        self.assertEqual(decline.data["match"]["rematch"]["status"], "declined")
        self.assertEqual(decline.data["match"]["rematch"]["declined_by_seat"], 1)

        # 5. New request -> expires after 60s
        c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        MatchRematchRequest.objects.filter(match_id=match_id, status="pending").update(
            expires_at=timezone.now() - timedelta(seconds=5)
        )
        poll_expired = c2.get(f"/api/games/matches/{match_id}/state/")
        self.assertEqual(poll_expired.status_code, 200)
        self.assertEqual(poll_expired.data["match"]["rematch"]["status"], "expired")

        # 6. Fresh request -> opponent accepts -> exactly ONE new match with rotated seats
        c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        acc = c2.post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(acc.status_code, 200)
        new_match_id = acc.data["match"]["id"]
        self.assertNotEqual(new_match_id, match_id)
        self.assertEqual(acc.data["match"]["players"][0]["display_name"], "RematchBeta")
        self.assertEqual(acc.data["match"]["players"][1]["display_name"], "RematchAlpha")
        self.assertEqual(acc.data["match"]["state"]["ply"], 0)
        self.assertEqual(acc.data["match"]["state"]["players"][0]["wallsRemaining"], 10)
        self.assertEqual(acc.data["match"]["state"]["players"][1]["wallsRemaining"], 10)

        # Original completed match remains untouched & links to new_match_id
        orig_state = c1.get(f"/api/games/matches/{match_id}/state/")
        self.assertEqual(orig_state.data["match"]["status"], "finished")
        self.assertEqual(orig_state.data["match"]["rematch_match_id"], new_match_id)
        self.assertEqual(orig_state.data["match"]["rematch"]["status"], "accepted")
        self.assertEqual(orig_state.data["match"]["rematch"]["resulting_match_id"], new_match_id)

        # Repeated accept returns the same resulting match without creating duplicates
        acc_again = c2.post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(acc_again.status_code, 200)
        self.assertEqual(acc_again.data["match"]["id"], new_match_id)
        self.assertEqual(GameMatch.objects.filter(mode="friend").count(), 2)

    def test_4p_rematch_requires_all_four_participants(self) -> None:
        clients = [self._guest(f"FourP_{i}")[0] for i in range(4)]
        r = clients[0].post(
            "/api/games/rooms/",
            {"mode": "four_player", "player_count": 4, "board_size": 9, "walls_per_player": 5},
            format="json",
        )
        code = r.data["room"]["code"]
        for c in clients[1:]:
            c.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        match_id = None
        for c in clients:
            rr = c.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
            if rr.data.get("match"):
                match_id = rr.data["match"]["id"]
        self.assertIsNotNone(match_id)

        # Three players resign -> seat 0 wins
        for c in clients[1:]:
            c.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")

        # Seat 0 requests rematch, seats 1 and 2 accept -> still pending (3/4)
        r0 = clients[0].post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        self.assertEqual(r0.data["match"]["rematch"]["status"], "pending")
        self.assertEqual(len(r0.data["match"]["rematch"]["accepted_seats"]), 1)
        self.assertEqual(len(r0.data["match"]["rematch"]["required_seats"]), 4)

        r1 = clients[1].post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(len(r1.data["match"]["rematch"]["accepted_seats"]), 2)
        self.assertIsNone(r1.data["match"]["rematch_match_id"])

        r2 = clients[2].post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(len(r2.data["match"]["rematch"]["accepted_seats"]), 3)
        self.assertIsNone(r2.data["match"]["rematch_match_id"])

        # Seat 3 accepts -> 4/4 -> creates rotated 4P match
        r3 = clients[3].post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(r3.status_code, 200)
        self.assertNotEqual(r3.data["match"]["id"], match_id)
        self.assertEqual(r3.data["match"]["player_count"], 4)
        self.assertEqual(r3.data["match"]["players"][0]["display_name"], "FourP_1")

    def test_tournament_rematch_rejected_and_tournament_context_serialized(self) -> None:
        from apps.tournaments.models import Tournament, TournamentMatch, TournamentParticipant

        c1, p1 = self._register("tourney_winner")
        c2, p2 = self._register("tourney_runnerup")
        u1 = User.objects.get(id=p1["id"])
        u2 = User.objects.get(id=p2["id"])

        tournament = Tournament.objects.create(
            title="Grand Championship Cup",
            format="single_elimination",
            status="active",
            max_participants=2,
            host=u1,
        )
        TournamentParticipant.objects.create(tournament=tournament, user=u1, seed=1)
        TournamentParticipant.objects.create(tournament=tournament, user=u2, seed=2)

        match_id = self._start_2p_friend_match(c1, c2)
        gm = GameMatch.objects.get(id=match_id)
        gm.mode = "tournament"
        gm.save(update_fields=["mode"])
        TournamentMatch.objects.create(
            tournament=tournament,
            round_number=1,
            bracket_slot=0,
            player1=u1,
            player2=u2,
            game_match=gm,
            status="active",
        )

        # Player 2 resigns -> Player 1 becomes tournament champion
        resign = c2.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        self.assertEqual(resign.status_code, 200)
        self.assertFalse(resign.data["match"]["rematch"]["can_request"])
        self.assertEqual(resign.data["match"]["tournament_context"]["tournament_id"], str(tournament.id))
        self.assertEqual(resign.data["match"]["tournament_context"]["viewer_outcome"], "eliminated")

        winner_state = c1.get(f"/api/games/matches/{match_id}/state/")
        self.assertEqual(winner_state.data["match"]["tournament_context"]["viewer_outcome"], "champion")
        self.assertEqual(winner_state.data["match"]["tournament_context"]["champion_name"], "tourney_winner")

        # Rematch request on a tournament match MUST be rejected with 400
        rematch_attempt = c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        self.assertEqual(rematch_attempt.status_code, 400)


class QuickPlayMatchmakingAndSessionRecoveryTest(TestCase):
    """Regression tests for 2-device Quick Play pairing, ghost prevention, split-brain guard, and active-session recovery."""

    def _guest(self, name: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post("/api/auth/guest/", {"display_name": name}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def test_quick_play_two_players_pair_recover_active_session_and_prevent_split_brain(self) -> None:
        c_mobile, _ = self._guest("MobileQuick")
        c_mac, _ = self._guest("MacQuick")

        # 1. Mobile clicks Quick Play -> searching ticket created
        t1 = c_mobile.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        self.assertEqual(t1.status_code, 201)
        self.assertEqual(t1.data["ticket"]["status"], "searching")
        ticket1_id = t1.data["ticket"]["id"]

        # Active session returns the searching ticket on reload
        sess_searching = c_mobile.get("/api/games/active-session/")
        self.assertEqual(sess_searching.status_code, 200)
        self.assertIsNotNone(sess_searching.data["active_ticket"])
        self.assertEqual(sess_searching.data["active_ticket"]["id"], ticket1_id)

        # 2. Mac clicks Quick Play -> immediately paired with Mobile
        t2 = c_mac.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        self.assertEqual(t2.status_code, 201)
        self.assertEqual(t2.data["ticket"]["status"], "matched")
        self.assertIsNotNone(t2.data["ticket"]["match"])
        mac_match_id = t2.data["ticket"]["match"]["id"]

        # 3. Mobile polls its ticket -> gets the EXACT SAME match
        poll1 = c_mobile.get(f"/api/matchmaking/queue/{ticket1_id}/")
        self.assertEqual(poll1.status_code, 200)
        self.assertEqual(poll1.data["ticket"]["status"], "matched")
        self.assertEqual(poll1.data["ticket"]["match"]["id"], mac_match_id)

        # 4. If Mac accidentally clicks Quick Play again while in active match -> recovers existing match (no split-brain queue!)
        t2_retry = c_mac.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        self.assertEqual(t2_retry.status_code, 201)
        self.assertEqual(t2_retry.data["ticket"]["status"], "matched")
        self.assertEqual(t2_retry.data["ticket"]["match"]["id"], mac_match_id)

        # 5. ActiveSessionView returns full serialized active_match for BOTH players on page reload
        sess_mobile = c_mobile.get("/api/games/active-session/")
        sess_mac = c_mac.get("/api/games/active-session/")
        self.assertEqual(sess_mobile.status_code, 200)
        self.assertEqual(sess_mac.status_code, 200)
        self.assertIsNotNone(sess_mobile.data["active_match"])
        self.assertIsNotNone(sess_mac.data["active_match"])
        self.assertEqual(sess_mobile.data["active_match"]["id"], mac_match_id)
        self.assertEqual(sess_mac.data["active_match"]["id"], mac_match_id)

    def test_stale_matchmaking_ticket_prevented_from_ghost_pairing(self) -> None:
        from apps.matchmaking.models import MatchmakingTicket

        c_ghost, _ = self._guest("GhostTab")
        c_live, _ = self._guest("LivePlayer")

        t_ghost = c_ghost.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        ghost_id = t_ghost.data["ticket"]["id"]

        # Simulate closed tab (no poll for 35 seconds > 20s heartbeat cutoff)
        MatchmakingTicket.objects.filter(id=ghost_id).update(
            updated_at=timezone.now() - timedelta(seconds=35)
        )

        # Live player joins Quick Play -> must NOT be paired with dead ghost ticket
        t_live = c_live.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
        )
        self.assertEqual(t_live.status_code, 201)
        self.assertEqual(t_live.data["ticket"]["status"], "searching")
        self.assertIsNone(t_live.data["ticket"]["match_id"])

        ghost_ticket = MatchmakingTicket.objects.get(id=ghost_id)
        self.assertEqual(ghost_ticket.status, "cancelled")


class DualAuthAndRankingPrivacyTest(TestCase):
    """Tests for dual Guest + Permanent Email auth, guest upgrade, email login, and zero-email Ranking privacy."""

    def test_permanent_email_register_login_duplicate_check_and_ranking_privacy(self) -> None:
        c_perm = APIClient()
        c_other = APIClient()

        # 1. Register permanent account with Name + Email + Password (no username required)
        reg = c_perm.post(
            "/api/auth/register/",
            {
                "display_name": "SumanChampion",
                "email": "Suman.Private@Example.com",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(reg.status_code, 201, reg.data)
        self.assertFalse(reg.data["profile"]["is_guest"])
        self.assertEqual(reg.data["profile"]["display_name"], "SumanChampion")
        self.assertEqual(reg.data["profile"]["email"], "suman.private@example.com")

        # 2. Duplicate email (case-insensitive) is rejected with 409
        dup = c_other.post(
            "/api/auth/register/",
            {
                "display_name": "AnotherPlayer",
                "email": "suman.private@example.com",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 409)

        # 3. Login with Email + Password works
        login = c_perm.post(
            "/api/auth/login/",
            {"email": "SUMAN.PRIVATE@example.com", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.data)
        self.assertEqual(login.data["profile"]["display_name"], "SumanChampion")
        self.assertEqual(login.data["profile"]["email"], "suman.private@example.com")
        username = login.data["profile"]["username"]

        # 4. Guest account creation + in-place upgrade to permanent email account
        g_res = c_other.post("/api/auth/guest/", {"display_name": "TempGuest"}, format="json")
        self.assertEqual(g_res.status_code, 201)
        guest_id = g_res.data["profile"]["id"]
        c_other.credentials(HTTP_AUTHORIZATION=f"Token {g_res.data['token']}")

        up_res = c_other.post(
            "/api/auth/register/",
            {
                "display_name": "UpgradedPro",
                "email": "upgraded.pro@example.com",
                "password": "StrongPassword123!",
                "upgrade_guest": True,
            },
            format="json",
        )
        self.assertEqual(up_res.status_code, 201, up_res.data)
        self.assertEqual(up_res.data["profile"]["id"], guest_id)
        self.assertFalse(up_res.data["profile"]["is_guest"])
        self.assertEqual(up_res.data["profile"]["email"], "upgraded.pro@example.com")
        c_other.credentials(HTTP_AUTHORIZATION=f"Token {up_res.data['token']}")

        # 5. Strict Privacy: Public Leaderboard & Public Player Profile NEVER expose email
        lb = c_other.get("/api/auth/leaderboard/?period=global")
        self.assertEqual(lb.status_code, 200)
        lb_text = str(lb.data)
        self.assertNotIn("suman.private@example.com", lb_text)
        self.assertNotIn("upgraded.pro@example.com", lb_text)
        for entry in lb.data.get("entries", []):
            self.assertNotIn("email", entry)

        pub_profile = c_other.get(f"/api/auth/players/{username}/")
        self.assertEqual(pub_profile.status_code, 200)
        self.assertNotIn("email", pub_profile.data["profile"])
        self.assertNotIn("suman.private@example.com", str(pub_profile.data))

        lobby = c_other.get("/api/games/lobby/")
        self.assertEqual(lobby.status_code, 200)
        self.assertNotIn("suman.private@example.com", str(lobby.data))
        self.assertNotIn("upgraded.pro@example.com", str(lobby.data))

    def test_strict_registration_validation_db_uniqueness_and_legacy_login_compat(self) -> None:
        from django.db import IntegrityError

        client = APIClient()

        # Missing display_name -> structured 400
        r_no_name = client.post(
            "/api/auth/register/",
            {"email": "noname@example.com", "password": "StrongPass987!"},
            format="json",
        )
        self.assertEqual(r_no_name.status_code, 400)
        self.assertIn("display_name", r_no_name.data.get("errors", {}))

        # Missing email -> structured 400
        r_no_email = client.post(
            "/api/auth/register/",
            {"display_name": "NoEmailUser", "password": "StrongPass987!"},
            format="json",
        )
        self.assertEqual(r_no_email.status_code, 400)
        self.assertIn("email", r_no_email.data.get("errors", {}))

        # Invalid email format -> structured 400
        r_bad_email = client.post(
            "/api/auth/register/",
            {"display_name": "BadEmailUser", "email": "not-an-email", "password": "StrongPass987!"},
            format="json",
        )
        self.assertEqual(r_bad_email.status_code, 400)
        self.assertIn("email", r_bad_email.data.get("errors", {}))

        # Weak / numeric-only / common password -> rejected by Django password validators
        for bad_pw in ("", "short", "12345678", "password"):
            r_bad_pw = client.post(
                "/api/auth/register/",
                {"display_name": "WeakPassUser", "email": "weak@example.com", "password": bad_pw},
                format="json",
            )
            self.assertEqual(r_bad_pw.status_code, 400, f"Expected 400 for password={bad_pw!r}")
            self.assertIn("password", r_bad_pw.data.get("errors", {}))

        # Guest-to-permanent upgrade also rejects incomplete payloads
        g = client.post("/api/auth/guest/", {"display_name": "UpgradeGuest"}, format="json")
        self.assertEqual(g.status_code, 201)
        client.credentials(HTTP_AUTHORIZATION=f"Token {g.data['token']}")
        r_bad_up = client.post(
            "/api/auth/register/",
            {"display_name": "UpgradeGuest", "password": "StrongPass987!", "upgrade_guest": True},
            format="json",
        )
        self.assertEqual(r_bad_up.status_code, 400)
        self.assertIn("email", r_bad_up.data.get("errors", {}))

        # DB-level case-insensitive email uniqueness via PlayerProfile.normalized_email
        from django.db import transaction

        u1 = User.objects.create_user(username="db_uniq_1", email="CaseTest@Example.com", password="StrongPass987!")
        PlayerProfile.objects.create(user=u1, display_name="DBUniq1", normalized_email="casetest@example.com", is_guest=False)
        u2 = User.objects.create_user(username="db_uniq_2", email="casetest@example.com", password="StrongPass987!")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                PlayerProfile.objects.create(user=u2, display_name="DBUniq2", normalized_email="casetest@example.com", is_guest=False)

        # Legacy username-only account (no email) remains intact and can still log in
        legacy_user = User.objects.create_user(username="legacy_player", password="LegacyPass987!")
        PlayerProfile.objects.create(user=legacy_user, display_name="Legacy Player", normalized_email=None, is_guest=False)
        anon = APIClient()
        legacy_login = anon.post(
            "/api/auth/login/",
            {"username": "legacy_player", "password": "LegacyPass987!"},
            format="json",
        )
        self.assertEqual(legacy_login.status_code, 200)
        self.assertEqual(legacy_login.data["profile"]["display_name"], "Legacy Player")


class MatchReactionsAndRivalryTest(TestCase):
    """Tests for ambient emoji reactions stream, since_reaction_seq polling, and Head-to-Head rivalry counter."""

    def _guest(self, name: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post("/api/auth/guest/", {"display_name": name}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def test_match_reactions_stream_and_head_to_head_rivalry(self) -> None:
        c1, _ = self._guest("EmojiAlpha")
        c2, _ = self._guest("EmojiBeta")
        c_spec, _ = self._guest("EmojiSpec")

        # Create & start 2P Bullet 1+0 match
        room_res = c1.post(
            "/api/games/rooms/",
            {"mode": "friend", "player_count": 2, "board_size": 9, "walls_per_player": 10, "time_control_sec": 60, "increment_sec": 0},
            format="json",
        )
        code = room_res.data["room"]["code"]
        c2.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        started = c2.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        match_id = started.data["match"]["id"]
        v1 = started.data["match"]["state_version"]

        # Spectator cannot send reactions
        spec_react = c_spec.post(f"/api/games/matches/{match_id}/react/", {"emoji": "🔥"}, format="json")
        self.assertEqual(spec_react.status_code, 403)

        # Invalid emoji rejected
        bad_react = c1.post(f"/api/games/matches/{match_id}/react/", {"emoji": "💩"}, format="json")
        self.assertEqual(bad_react.status_code, 400)

        # Player 1 sends valid emoji + tactical label
        ok_react = c1.post(
            f"/api/games/matches/{match_id}/react/",
            {"emoji": "🔥", "label": "Close!"},
            format="json",
        )
        self.assertEqual(ok_react.status_code, 200)
        seq = ok_react.data["reaction"]["seq"]
        self.assertEqual(ok_react.data["reaction"]["seat"], 0)

        # Player 2 polls with unchanged since_version -> still receives new reaction
        poll = c2.get(f"/api/games/matches/{match_id}/state/?since_version={v1}&since_reaction_seq=0")
        self.assertEqual(poll.status_code, 200)
        self.assertTrue(poll.data["unchanged"])
        self.assertEqual(len(poll.data["reactions"]), 1)
        self.assertEqual(poll.data["reactions"][0]["emoji"], "🔥")
        self.assertEqual(poll.data["reactions"][0]["label"], "Close!")

        # Polling with since_reaction_seq=seq returns empty list
        poll2 = c2.get(f"/api/games/matches/{match_id}/state/?since_version={v1}&since_reaction_seq={seq}")
        self.assertEqual(poll2.data["reactions"], [])

        # Complete match (seat 1 resigns -> seat 0 wins) and trigger rematch -> verify Head-to-Head counter (1-0)
        c2.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        c1.post(f"/api/games/matches/{match_id}/rematch/", {"action": "request"}, format="json")
        rematch = c2.post(f"/api/games/matches/{match_id}/rematch/", {"action": "accept"}, format="json")
        self.assertEqual(rematch.status_code, 200)
        h2h = rematch.data["match"]["head_to_head"]
        self.assertIsNotNone(h2h)
        self.assertEqual(h2h["total"], 1)
        # Seats swapped on rematch: seat 0 is EmojiBeta (0 wins), seat 1 is EmojiAlpha (1 win)
        self.assertEqual(h2h["p1_wins"], 0)
        self.assertEqual(h2h["p2_wins"], 1)


class FriendsAndDirectChallengeTest(TestCase):
    """Tests for Friendship requests, online presence, 1-tap Direct Challenges, and aligned Rank Tiers."""

    def _guest(self, name: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post("/api/auth/guest/", {"display_name": name}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def test_friend_request_accept_online_presence_and_direct_challenge(self) -> None:
        from apps.accounts.models import get_rating_division

        # Verify backend rank tiers align with frontend RANK_TIERS (1100/1300/1500/1700/1900)
        self.assertEqual(get_rating_division(1050)["id"], "bronze")
        self.assertEqual(get_rating_division(1200)["id"], "silver")
        self.assertEqual(get_rating_division(1350)["id"], "gold")
        self.assertEqual(get_rating_division(1550)["id"], "platinum")
        self.assertEqual(get_rating_division(1750)["id"], "diamond")
        self.assertEqual(get_rating_division(1950)["id"], "grandmaster")

        c1, p1 = self._guest("FriendOne")
        c2, p2 = self._guest("FriendTwo")

        # 1. Send friend request
        req = c1.post("/api/auth/friends/request/", {"username": p2["username"]}, format="json")
        self.assertEqual(req.status_code, 201, req.data)
        self.assertEqual(req.data["status"], "pending")
        fr_id = req.data["friendship_id"]

        # 2. FriendTwo sees incoming request and accepts
        lst2 = c2.get("/api/auth/friends/")
        self.assertEqual(lst2.status_code, 200)
        self.assertEqual(len(lst2.data["incoming_requests"]), 1)

        acc = c2.post(f"/api/auth/friends/{fr_id}/respond/", {"action": "accept"}, format="json")
        self.assertEqual(acc.status_code, 200)
        self.assertEqual(acc.data["status"], "accepted")

        # 3. FriendOne sees FriendTwo in friends list with live is_online=True
        lst1 = c1.get("/api/auth/friends/")
        self.assertEqual(len(lst1.data["friends"]), 1)
        self.assertEqual(lst1.data["friends"][0]["player"]["username"], p2["username"])
        self.assertTrue(lst1.data["friends"][0]["is_online"])

        # 4. FriendOne sends 1-tap 3+2 Direct Challenge
        ch = c1.post(
            "/api/auth/challenges/",
            {"username": p2["username"], "time_control_sec": 180, "increment_sec": 2, "board_size": 9, "walls_per_player": 10},
            format="json",
        )
        self.assertEqual(ch.status_code, 201, ch.data)
        ch_id = ch.data["challenge"]["id"]

        # 5. FriendTwo accepts -> live GameMatch is created immediately!
        ch_acc = c2.post(f"/api/auth/challenges/{ch_id}/respond/", {"action": "accept"}, format="json")
        self.assertEqual(ch_acc.status_code, 200, ch_acc.data)
        self.assertIsNotNone(ch_acc.data.get("match"))
        self.assertEqual(ch_acc.data["match"]["status"], "playing")
        self.assertEqual(ch_acc.data["match"]["time_control_sec"], 180)
        self.assertEqual(ch_acc.data["match"]["increment_sec"], 2)


class ProMaxRankedSystemTest(TestCase):
    """Tests for Pro-Max ELO, Placement Calibration, Demotion Shield, Bot Gauntlet, Streaks, Clash RP & Leaderboard telemetry."""

    def _register(self, username: str) -> tuple[APIClient, dict]:
        client = APIClient()
        res = client.post(
            "/api/auth/register/",
            {
                "username": username,
                "email": f"{username}@example.com",
                "password": "StrongPass123!",
                "display_name": username,
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
        return client, res.data["profile"]

    def test_bot_gauntlet_win_loss_streak_shield_cap_and_leaderboard_telemetry(self) -> None:
        c, prof = self._register("gauntlet_hero")
        self.assertEqual(prof["elo_rating"], 1200)

        # 1. Win #1 vs Hard Tactician (1650) -> placement K=64 + upset + dominant + daily boost
        w1 = c.post(
            "/api/games/bot-match-result/",
            {
                "match_client_id": "bot-m1",
                "difficulty": "hard",
                "personality": "tactician",
                "result": "win",
                "ply": 18,
                "walls_remaining": 5,
            },
            format="json",
        )
        self.assertEqual(w1.status_code, 200, w1.data)
        rc1 = w1.data["rating_change"]
        self.assertGreater(rc1["delta"], 0)
        self.assertGreater(rc1["rp_delta"], 0)
        self.assertTrue(rc1["breakdown"]["is_placement"])
        self.assertEqual(rc1["breakdown"]["daily_bonus"], 5)
        self.assertGreater(rc1["breakdown"]["dominant_bonus"], 0)

        # Duplicate submission with same match_client_id is strictly idempotent
        w1_dup = c.post(
            "/api/games/bot-match-result/",
            {"match_client_id": "bot-m1", "difficulty": "hard", "personality": "tactician", "result": "win", "ply": 18, "walls_remaining": 5},
            format="json",
        )
        self.assertTrue(w1_dup.data["duplicate"])
        self.assertEqual(w1_dup.data["profile"]["elo_rating"], w1.data["profile"]["elo_rating"])

        # 2. Loss deducts ELO fairly (--)
        before_loss = w1.data["profile"]["elo_rating"]
        l1 = c.post(
            "/api/games/bot-match-result/",
            {"match_client_id": "bot-loss-1", "difficulty": "medium", "personality": "balanced", "result": "loss", "ply": 14, "walls_remaining": 2},
            format="json",
        )
        self.assertEqual(l1.status_code, 200)
        self.assertLess(l1.data["rating_change"]["delta"], 0)
        self.assertLess(l1.data["profile"]["elo_rating"], before_loss)

        # 3. Demotion Shield protects Gold floor (1300) when player promotes to Gold then loses
        p_obj = PlayerProfile.objects.get(user__username="gauntlet_hero")
        p_obj.elo_rating = 1305
        p_obj.demotion_shield_games = 2
        p_obj.save(update_fields=["elo_rating", "demotion_shield_games"])
        l_shield = c.post(
            "/api/games/bot-match-result/",
            {"match_client_id": "bot-shield-1", "difficulty": "easy", "personality": "balanced", "result": "loss", "ply": 12, "walls_remaining": 0},
            format="json",
        )
        self.assertEqual(l_shield.status_code, 200)
        self.assertTrue(l_shield.data["rating_change"]["breakdown"]["shield_saved"])
        self.assertEqual(l_shield.data["profile"]["elo_rating"], 1300)
        self.assertEqual(l_shield.data["profile"]["demotion_shield_games"], 1)

        # 4. Bot Gauntlet ELO ceiling caps wins at 1550 while still awarding Clash RP
        p_obj.refresh_from_db()
        p_obj.elo_rating = 1545
        p_obj.save(update_fields=["elo_rating"])
        w_cap = c.post(
            "/api/games/bot-match-result/",
            {"match_client_id": "bot-cap-1", "difficulty": "hard", "personality": "tactician", "result": "win", "ply": 20, "walls_remaining": 4},
            format="json",
        )
        self.assertEqual(w_cap.status_code, 200)
        self.assertEqual(w_cap.data["profile"]["elo_rating"], 1550)
        self.assertTrue(w_cap.data["rating_change"]["breakdown"]["bot_capped"])
        self.assertGreater(w_cap.data["rating_change"]["rp_delta"], 0)

        # 5. Leaderboard returns Pro-Max telemetry + `me` sticky rank summary across modes
        lb = c.get("/api/auth/leaderboard/?period=global&mode=all")
        self.assertEqual(lb.status_code, 200)
        self.assertIsNotNone(lb.data["me"])
        self.assertEqual(lb.data["me"]["rank"], 1)
        self.assertEqual(lb.data["me"]["next_division"], "Diamond")
        self.assertEqual(lb.data["me"]["pts_to_next"], 150)
        self.assertGreater(lb.data["me"]["clash_rp"], 0)
        self.assertGreater(len(lb.data["me"]["recent_form"]), 0)

        lb_bot = c.get("/api/auth/leaderboard/?period=weekly&mode=bot_gauntlet")
        self.assertEqual(lb_bot.status_code, 200)
        self.assertEqual(len(lb_bot.data["players"]), 1)
        self.assertGreater(lb_bot.data["players"][0]["period_rp"], 0)



