"""Phase 4 automated tests: Four-Player Arena online & Tournament System."""

from __future__ import annotations

from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient, APITestCase

from apps.accounts.models import PlayerAchievement, PlayerProfile
from apps.games.models import GameMatch
from apps.games.services import process_elo_and_stats
from apps.tournaments.models import Tournament, TournamentMatch


def make_user_client(username: str) -> tuple[User, APIClient]:
    user = User.objects.create_user(username=username, password="Password123!")
    PlayerProfile.objects.get_or_create(
        user=user, defaults={"display_name": username, "is_guest": False}
    )
    token, _ = Token.objects.get_or_create(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return user, client


class FourPlayerOnlineTests(APITestCase):
    def setUp(self) -> None:
        self.u1, self.c1 = make_user_client("four_p1")
        self.u2, self.c2 = make_user_client("four_p2")
        self.u3, self.c3 = make_user_client("four_p3")
        self.u4, self.c4 = make_user_client("four_p4")
        self.u5, self.c5 = make_user_client("four_p5")

    def test_four_player_room_match_elimination_and_replay(self) -> None:
        res = self.c1.post(
            "/api/games/rooms/",
            {"mode": "four_player", "player_count": 4, "board_size": 9, "walls_per_player": 5},
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        code = res.data["room"]["code"]
        self.assertEqual(res.data["room"]["player_count"], 4)
        self.assertEqual(res.data["room"]["walls_per_player"], 5)

        # Players 2, 3, 4 join; duplicate join is idempotent; 5th player gets 409
        for client in (self.c2, self.c3, self.c4):
            j = client.post(f"/api/games/rooms/{code}/join/", {}, format="json")
            self.assertEqual(j.status_code, 200)
        dup = self.c2.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(dup.status_code, 200)
        self.assertEqual(len(dup.data["room"]["participants"]), 4)

        overflow = self.c5.post(f"/api/games/rooms/{code}/join/", {}, format="json")
        self.assertEqual(overflow.status_code, 409)

        # Ready up all remaining players -> match starts automatically on 4th ready
        self.c2.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        self.c3.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        r4 = self.c4.post(f"/api/games/rooms/{code}/ready/", {"is_ready": True}, format="json")
        self.assertEqual(r4.status_code, 200)
        match_id = r4.data["match"]["id"]
        self.assertEqual(r4.data["match"]["player_count"], 4)
        self.assertEqual(len(r4.data["match"]["clocks_ms"]), 4)

        # Turn rotation: Seat 0 -> Seat 1 -> Seat 2 -> Seat 3 -> Seat 0
        m0 = self.c1.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 7, "col": 4}}},
            format="json",
        )
        self.assertEqual(m0.status_code, 200)
        self.assertEqual(m0.data["match"]["state"]["currentPlayerIndex"], 1)

        # Out-of-turn move by seat 2 rejected
        bad = self.c3.post(
            f"/api/games/matches/{match_id}/move/",
            {"action": {"type": "pawn", "to": {"row": 4, "col": 1}}},
            format="json",
        )
        self.assertEqual(bad.status_code, 409)

        # Seat 1 resigns -> eliminated, match continues, turn advances to Seat 2!
        res1 = self.c2.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.data["match"]["status"], "playing")
        self.assertTrue(res1.data["match"]["state"]["players"][1]["eliminated"])
        self.assertEqual(res1.data["match"]["state"]["currentPlayerIndex"], 2)

        # Seat 2 and Seat 3 resign -> Seat 0 wins as last remaining active player
        self.c3.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        res3 = self.c4.post(f"/api/games/matches/{match_id}/resign/", {}, format="json")
        self.assertEqual(res3.status_code, 200)
        self.assertEqual(res3.data["match"]["status"], "finished")
        self.assertEqual(res3.data["match"]["winner_seat"], 0)

        # Four-player achievement awarded to winner
        p1_profile = PlayerProfile.objects.get(user=self.u1)
        codes = set(
            PlayerAchievement.objects.filter(player=p1_profile).values_list(
                "achievement__code", flat=True
            )
        )
        self.assertIn("four_player_victor", codes)

        # Replay Studio bundle supports 4-player match
        rep = self.c5.get(f"/api/games/matches/{match_id}/replay/")
        self.assertEqual(rep.status_code, 200)
        self.assertEqual(rep.data["replay"]["player_count"], 4)
        self.assertEqual(len(rep.data["replay"]["players"]), 4)

    def test_four_player_casual_matchmaking_pairs_four_players(self) -> None:
        t1 = self.c1.post("/api/matchmaking/queue/", {"mode": "four_player"}, format="json")
        t2 = self.c2.post("/api/matchmaking/queue/", {"mode": "four_player"}, format="json")
        t3 = self.c3.post("/api/matchmaking/queue/", {"mode": "four_player"}, format="json")
        self.assertEqual(t1.data["ticket"]["status"], "searching")
        self.assertEqual(t2.data["ticket"]["status"], "searching")
        self.assertEqual(t3.data["ticket"]["status"], "searching")

        t4 = self.c4.post("/api/matchmaking/queue/", {"mode": "four_player"}, format="json")
        self.assertEqual(t4.status_code, 201)
        self.assertEqual(t4.data["ticket"]["status"], "matched")
        match_id = t4.data["ticket"]["match_id"]
        self.assertIsNotNone(match_id)

        # All 4 players see the exact same 4-player match
        s1 = self.c1.get(f"/api/matchmaking/queue/{t1.data['ticket']['id']}/")
        self.assertEqual(s1.data["ticket"]["match_id"], match_id)
        match = GameMatch.objects.get(id=match_id)
        self.assertEqual(match.player_count, 4)
        self.assertEqual(match.walls_per_player, 5)


class TournamentSystemTests(APITestCase):
    def setUp(self) -> None:
        self.u1, self.c1 = make_user_client("tour_p1")
        self.u2, self.c2 = make_user_client("tour_p2")
        self.u3, self.c3 = make_user_client("tour_p3")
        self.u4, self.c4 = make_user_client("tour_p4")
        self.clients_by_username = {
            "tour_p1": self.c1,
            "tour_p2": self.c2,
            "tour_p3": self.c3,
            "tour_p4": self.c4,
        }

    def test_single_elimination_bracket_and_idempotent_progression(self) -> None:
        create = self.c1.post(
            "/api/tournaments/create/",
            {
                "title": "Spring Open Cup",
                "format": "single_elimination",
                "visibility": "public",
                "max_participants": 4,
                "season_label": "Season 1 — 2026",
            },
            format="json",
        )
        self.assertEqual(create.status_code, 201)
        tid = create.data["tournament"]["id"]

        for client in (self.c2, self.c3, self.c4):
            j = client.post(f"/api/tournaments/{tid}/join/", {}, format="json")
            self.assertEqual(j.status_code, 200)

        # Duplicate join is idempotent
        dup = self.c2.post(f"/api/tournaments/{tid}/join/", {}, format="json")
        self.assertEqual(dup.status_code, 200)
        self.assertEqual(dup.data["tournament"]["participants_count"], 4)

        # Start tournament -> Round 1 has 2 active matches
        start = self.c1.post(f"/api/tournaments/{tid}/start/", {}, format="json")
        self.assertEqual(start.status_code, 200)
        self.assertEqual(start.data["tournament"]["status"], "active")
        r1_matches = start.data["tournament"]["matches"]
        self.assertEqual(len(r1_matches), 2)

        # Finish both Round 1 matches via resignation by player2
        for tm in r1_matches:
            loser_client = self.clients_by_username[tm["player2"]["username"]]
            r = loser_client.post(f"/api/games/matches/{tm['game_match_id']}/resign/", {}, format="json")
            self.assertEqual(r.status_code, 200)

        # Re-running process_elo_and_stats must not duplicate Round 2 matches
        gm0 = GameMatch.objects.get(id=r1_matches[0]["game_match_id"])
        process_elo_and_stats(gm0)

        detail = self.c1.get(f"/api/tournaments/{tid}/").data["tournament"]
        self.assertEqual(detail["current_round"], 2)
        r2_matches = [m for m in detail["matches"] if m["round_number"] == 2]
        self.assertEqual(len(r2_matches), 1)

        # Finish Final
        final = r2_matches[0]
        final_loser = self.clients_by_username[final["player2"]["username"]]
        final_winner_username = final["player1"]["username"]
        final_loser.post(f"/api/games/matches/{final['game_match_id']}/resign/", {}, format="json")

        finished = self.c1.get(f"/api/tournaments/{tid}/").data["tournament"]
        self.assertEqual(finished["status"], "finished")
        self.assertEqual(finished["winner"]["username"], final_winner_username)

        champ_profile = PlayerProfile.objects.get(user__username=final_winner_username)
        champ_badges = set(
            PlayerAchievement.objects.filter(player=champ_profile).values_list(
                "achievement__code", flat=True
            )
        )
        self.assertIn("tournament_entrant", champ_badges)
        self.assertIn("tournament_champion", champ_badges)

    def test_private_round_robin_invite_code_and_standings(self) -> None:
        create = self.c1.post(
            "/api/tournaments/create/",
            {
                "title": "Friends Round Robin",
                "format": "round_robin",
                "visibility": "private",
                "max_participants": 3,
            },
            format="json",
        )
        self.assertEqual(create.status_code, 201)
        tid = create.data["tournament"]["id"]
        code = create.data["tournament"]["invite_code"]

        # Joining without invite code rejected
        denied = self.c2.post(f"/api/tournaments/{tid}/join/", {}, format="json")
        self.assertEqual(denied.status_code, 403)

        # Joining via invite code works
        ok2 = self.c2.post("/api/tournaments/join-code/", {"invite_code": code}, format="json")
        self.assertEqual(ok2.status_code, 200)
        ok3 = self.c3.post(f"/api/tournaments/{tid}/join/", {"invite_code": code}, format="json")
        self.assertEqual(ok3.status_code, 200)

        start = self.c1.post(f"/api/tournaments/{tid}/start/", {}, format="json")
        self.assertEqual(start.status_code, 200)
        # 3 players round robin = 3 unique pairings
        matches = start.data["tournament"]["matches"]
        self.assertEqual(len(matches), 3)

        # Make tour_p1 win all its games, and tour_p2 beat tour_p3
        for tm in matches:
            p1_name = tm["player1"]["username"]
            p2_name = tm["player2"]["username"]
            if p1_name == "tour_p1" or (p1_name == "tour_p2" and p2_name == "tour_p3"):
                loser = p2_name
            else:
                loser = p1_name
            self.clients_by_username[loser].post(
                f"/api/games/matches/{tm['game_match_id']}/resign/", {}, format="json"
            )

        done = self.c1.get(f"/api/tournaments/{tid}/").data["tournament"]
        self.assertEqual(done["status"], "finished")
        self.assertEqual(done["winner"]["username"], "tour_p1")
        self.assertEqual(done["participants"][0]["points"], 2.0)
        self.assertEqual(done["participants"][1]["points"], 1.0)
        self.assertEqual(done["participants"][2]["points"], 0.0)
