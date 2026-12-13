"""Multi-process SQLite concurrency verification for PathClash (WAL & DELETE modes).

Spawns separate OS worker processes via subprocess.Popen hitting an isolated temporary
file-backed SQLite database simultaneously (using a synchronized timestamp gate) to verify:
1. Move Race: 4 concurrent OS processes submitting moves at the same ply produce
   exactly 1 accepted move (200), 3 conflict rejections (409), 0 duplicate plies.
2. Quick Play Matchmaking: 4 fresh available players concurrently joining Quick Play
   produce exactly 2 unique matches with zero duplicate pairings.
3. Active-Match Recovery Guard Regression: 2 players already in an active playing match
   concurrently calling Quick Play recover their existing match instead of entering
   conflicting queues, while 2 fresh players pair into 1 Quick Play match.
4. Multi-Tab Same-User Matchmaking: 4 concurrent OS processes for the exact same user
   joining Quick Play leave at most 1 active searching ticket and never self-pair.
5. Room Concurrency, Host Departure & Auto-Start: concurrent joins racing for remaining
   room slots accept only the exact capacity (409 for overflow), host departure migrates
   host cleanly, and concurrent ready calls auto-create exactly 1 match.
6. Concurrent Rematch Acceptance: multiple OS processes concurrently accepting a pending
   rematch create exactly 1 new match with zero duplicates.
7. Tournament Registration Race: 3 concurrent OS processes racing for 2 remaining slots
   produce exactly 2 accepted joins (200) and 1 full rejection (409).

Runs every scenario with independent users/fixtures in BOTH SQLite WAL and DELETE journal
modes using isolated temporary databases (never touching dev or production databases).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def _setup_django_with_db(db_path: str, journal_mode: str) -> None:
    backend_dir = str(Path(__file__).resolve().parents[2])
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.drf_cfg"
    os.environ["PATHCLASH_SQLITE_PATH"] = db_path
    os.environ["PATHCLASH_SQLITE_JOURNAL_MODE"] = journal_mode.upper()

    import django
    from django.conf import settings
    from django.db import connections

    django.setup()
    settings.DATABASES["default"]["NAME"] = db_path
    connections.close_all()


def _wait_until(target_ts: float) -> None:
    remaining = target_ts - time.time()
    if remaining > 0:
        time.sleep(remaining)


def _authed_client(username: str):
    from django.contrib.auth import get_user_model
    from rest_framework.authtoken.models import Token
    from rest_framework.test import APIClient

    User = get_user_model()
    user = User.objects.get(username=username)
    token = Token.objects.get(user=user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    return user, client


def _run_worker(mode: str, db_path: str, journal_mode: str, arg1: str, arg2: str, start_ts: float) -> None:
    _setup_django_with_db(db_path, journal_mode)

    if mode == "move":
        from django.contrib.auth import get_user_model
        from apps.games.services import apply_authoritative_move

        match_id, username = arg1, arg2
        user = get_user_model().objects.get(username=username)
        _wait_until(start_ts)
        _, err, code = apply_authoritative_move(
            match_id=match_id,
            user=user,
            action={"type": "pawn", "to": {"row": 7, "col": 4}},
            expected_version=1,
        )
        print(json.dumps({"code": code, "error": err}))

    elif mode == "queue":
        _, client = _authed_client(arg1)
        _wait_until(start_ts)
        res = client.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
            HTTP_HOST="localhost",
        )
        ticket = res.data.get("ticket", {}) if isinstance(res.data, dict) else {}
        print(
            json.dumps(
                {
                    "code": res.status_code,
                    "status": ticket.get("status"),
                    "match_id": ticket.get("match_id"),
                    "ticket_id": ticket.get("id"),
                }
            )
        )

    elif mode == "room_join":
        room_code, username = arg1, arg2
        _, client = _authed_client(username)
        _wait_until(start_ts)
        res = client.post(f"/api/games/rooms/{room_code}/join/", {}, format="json", HTTP_HOST="localhost")
        print(json.dumps({"code": res.status_code, "username": username}))

    elif mode == "room_ready":
        room_code, username = arg1, arg2
        _, client = _authed_client(username)
        _wait_until(start_ts)
        res = client.post(
            f"/api/games/rooms/{room_code}/ready/",
            {"is_ready": True},
            format="json",
            HTTP_HOST="localhost",
        )
        match = res.data.get("match") if isinstance(res.data, dict) else None
        room = res.data.get("room", {}) if isinstance(res.data, dict) else {}
        print(
            json.dumps(
                {
                    "code": res.status_code,
                    "match_id": match.get("id") if isinstance(match, dict) else room.get("active_match_id"),
                }
            )
        )

    elif mode == "rematch_accept":
        match_id, username = arg1, arg2
        _, client = _authed_client(username)
        _wait_until(start_ts)
        res = client.post(
            f"/api/games/matches/{match_id}/rematch/",
            {"action": "accept"},
            format="json",
            HTTP_HOST="localhost",
        )
        match = res.data.get("match", {}) if isinstance(res.data, dict) else {}
        print(json.dumps({"code": res.status_code, "match_id": match.get("id")}))

    elif mode == "tournament_join":
        tid, username = arg1, arg2
        _, client = _authed_client(username)
        _wait_until(start_ts)
        res = client.post(f"/api/tournaments/{tid}/join/", {}, format="json", HTTP_HOST="localhost")
        print(json.dumps({"code": res.status_code}))


def _spawn_workers(
    script_path: str,
    mode: str,
    db_path: str,
    journal_mode: str,
    tasks: list[tuple[str, str]],
    lead_sec: float = 1.0,
) -> list[dict]:
    from django.db import connections

    connections.close_all()
    start_ts = time.time() + lead_sec
    procs = [
        subprocess.Popen(
            [
                sys.executable,
                script_path,
                "--worker",
                mode,
                db_path,
                journal_mode,
                arg1,
                arg2,
                str(start_ts),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        for arg1, arg2 in tasks
    ]
    results = []
    for p in procs:
        out, err = p.communicate(timeout=30)
        assert p.returncode == 0, f"Worker '{mode}' failed ({p.returncode}) in {journal_mode}: {err}\n{out}"
        results.append(json.loads(out.strip().splitlines()[-1]))
    return results


def _create_isolated_users(prefix: str, count: int):
    from django.contrib.auth import get_user_model
    from rest_framework.authtoken.models import Token
    from apps.accounts.models import PlayerProfile

    User = get_user_model()
    users = []
    for idx in range(count):
        uname = f"{prefix}_{idx}"
        email = f"{uname}@example.com"
        u = User.objects.create_user(username=uname, email=email, password="StrongPassword123!")
        PlayerProfile.objects.create(
            user=u,
            display_name=f"{prefix} {idx}",
            normalized_email=email,
            is_guest=False,
        )
        Token.objects.create(user=u)
        users.append(u)
    return users


def run_suite_for_journal_mode(journal_mode: str) -> None:
    script_path = str(Path(__file__).resolve())
    mode_upper = journal_mode.upper()

    with tempfile.TemporaryDirectory(prefix=f"pathclash_mp_{journal_mode.lower()}_") as tmpdir:
        db_path = os.path.join(tmpdir, f"concurrency_{journal_mode.lower()}.sqlite3")
        _setup_django_with_db(db_path, mode_upper)

        from django.core.management import call_command
        from django.db import connection
        from rest_framework.test import APIClient
        from rest_framework.authtoken.models import Token
        from apps.games.models import GameMatch, GameMove
        from apps.games.services import create_match_from_players
        from apps.matchmaking.models import MatchmakingTicket
        from apps.tournaments.models import Tournament, TournamentParticipant

        call_command("migrate", verbosity=0)

        with connection.cursor() as cur:
            cur.execute("PRAGMA journal_mode;")
            actual_jm = str(cur.fetchone()[0]).upper()
        assert actual_jm == mode_upper, f"Expected SQLite journal_mode={mode_upper}, got {actual_jm}"

        # Scenario 1: 4 concurrent OS processes submitting the exact same move
        s1_users = _create_isolated_users("s1_move", 2)
        s1_match = create_match_from_players(s1_users[0], s1_users[1], mode="ranked")
        move_results = _spawn_workers(
            script_path,
            "move",
            db_path,
            mode_upper,
            [(str(s1_match.id), s1_users[0].username) for _ in range(4)],
        )
        move_codes = [r["code"] for r in move_results]
        assert move_codes.count(200) == 1, f"[{mode_upper}] Expected 1 accepted move, got {move_results}"
        assert move_codes.count(409) == 3, f"[{mode_upper}] Expected 3 conflict rejections, got {move_results}"
        assert GameMove.objects.filter(match_id=s1_match.id).count() == 1
        assert GameMatch.objects.get(id=s1_match.id).state_version == 2

        # Scenario 2: 4 fresh available players concurrently joining Quick Play -> 2 unique matches
        s2_users = _create_isolated_users("s2_qp", 4)
        s2_results = _spawn_workers(
            script_path,
            "queue",
            db_path,
            mode_upper,
            [(u.username, "_") for u in s2_users],
        )
        assert all(r["code"] == 201 for r in s2_results), f"[{mode_upper}] Quick Play errors: {s2_results}"
        s2_user_ids = {u.id for u in s2_users}
        s2_matches = [
            m
            for m in GameMatch.objects.filter(mode="quick")
            if m.player1_id in s2_user_ids or m.player2_id in s2_user_ids
        ]
        assert len(s2_matches) == 2, f"[{mode_upper}] Expected 2 unique Quick Play matches, got {len(s2_matches)}"
        paired_ids = {m.player1_id for m in s2_matches} | {m.player2_id for m in s2_matches}
        assert paired_ids == s2_user_ids, f"[{mode_upper}] All 4 available players must be uniquely paired"

        # Scenario 3: Active-match recovery guard regression (2 busy players + 2 free players)
        s3_users = _create_isolated_users("s3_guard", 4)
        existing_match = create_match_from_players(s3_users[0], s3_users[1], mode="ranked")
        s3_results = _spawn_workers(
            script_path,
            "queue",
            db_path,
            mode_upper,
            [(u.username, "_") for u in s3_users],
        )
        assert all(r["code"] == 201 for r in s3_results), f"[{mode_upper}] Recovery guard errors: {s3_results}"
        # Busy players (indices 0, 1) must recover existing_match instead of joining Quick Play
        assert s3_results[0]["match_id"] == str(existing_match.id), f"[{mode_upper}] Busy p0 did not recover active match"
        assert s3_results[1]["match_id"] == str(existing_match.id), f"[{mode_upper}] Busy p1 did not recover active match"
        s3_free_ids = {s3_users[2].id, s3_users[3].id}
        s3_qp_matches = [
            m
            for m in GameMatch.objects.filter(mode="quick")
            if m.player1_id in s3_free_ids or m.player2_id in s3_free_ids
        ]
        assert len(s3_qp_matches) == 1, f"[{mode_upper}] Expected 1 Quick Play match for 2 free players, got {len(s3_qp_matches)}"
        assert {s3_qp_matches[0].player1_id, s3_qp_matches[0].player2_id} == s3_free_ids

        # Scenario 4: Simultaneous matchmaking requests from multiple tabs (same user x4)
        s4_user = _create_isolated_users("s4_tabs", 1)[0]
        s4_results = _spawn_workers(
            script_path,
            "queue",
            db_path,
            mode_upper,
            [(s4_user.username, "_") for _ in range(4)],
        )
        assert all(r["code"] == 201 for r in s4_results), f"[{mode_upper}] Multi-tab errors: {s4_results}"
        assert all(r["match_id"] is None for r in s4_results), f"[{mode_upper}] Same user must never self-pair: {s4_results}"
        active_tickets = MatchmakingTicket.objects.filter(user=s4_user, status="searching").count()
        assert active_tickets == 1, f"[{mode_upper}] Expected exactly 1 active searching ticket for multi-tab user, got {active_tickets}"
        # Cancel so it cannot interfere with any later scenario
        MatchmakingTicket.objects.filter(user=s4_user, status="searching").update(status="cancelled")

        # Scenario 5: Concurrent room joins, host departure (migration) & concurrent ready auto-start
        s5_users = _create_isolated_users("s5_room", 6)
        host_client = APIClient()
        host_client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.get(user=s5_users[0]).key}")
        room_res = host_client.post(
            "/api/games/rooms/",
            {"mode": "friend", "player_count": 2, "board_size": 9, "walls_per_player": 10},
            format="json",
            HTTP_HOST="localhost",
        )
        assert room_res.status_code == 201, room_res.data
        room_code = room_res.data["room"]["code"]

        # 4 contenders race for the 1 open seat in a 2P room -> exactly 1 succeeds (200), 3 rejected (409)
        join_results = _spawn_workers(
            script_path,
            "room_join",
            db_path,
            mode_upper,
            [(room_code, s5_users[i].username) for i in (1, 2, 3, 4)],
        )
        join_codes = [r["code"] for r in join_results]
        assert join_codes.count(200) == 1, f"[{mode_upper}] Expected 1 room join accepted, got {join_results}"
        assert join_codes.count(409) == 3, f"[{mode_upper}] Expected 3 full-room rejections, got {join_results}"
        winner_username = next(r["username"] for r in join_results if r["code"] == 200)

        # Original host leaves -> host migrates cleanly to winner_username
        leave_res = host_client.post(f"/api/games/rooms/{room_code}/leave/", {}, format="json", HTTP_HOST="localhost")
        assert leave_res.status_code == 200, leave_res.data
        assert leave_res.data["room"]["occupied_seats"] == 1
        assert leave_res.data["room"]["host_id"] == next(u.id for u in s5_users if u.username == winner_username)

        # Fresh player (s5_users[5]) joins the migrated room, then both concurrently mark ready -> 1 match auto-created
        joiner_client = APIClient()
        joiner_client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.get(user=s5_users[5]).key}")
        j_res = joiner_client.post(f"/api/games/rooms/{room_code}/join/", {}, format="json", HTTP_HOST="localhost")
        assert j_res.status_code == 200, j_res.data

        ready_results = _spawn_workers(
            script_path,
            "room_ready",
            db_path,
            mode_upper,
            [(room_code, winner_username), (room_code, s5_users[5].username)],
        )
        assert all(r["code"] == 200 for r in ready_results), f"[{mode_upper}] Room ready errors: {ready_results}"
        room_matches = list(GameMatch.objects.filter(room__code=room_code))
        assert len(room_matches) == 1, f"[{mode_upper}] Expected exactly 1 auto-started room match, got {len(room_matches)}"

        # Scenario 6: Concurrent rematch acceptance -> exactly 1 new match created
        s6_users = _create_isolated_users("s6_rematch", 2)
        s6_match = create_match_from_players(s6_users[0], s6_users[1], mode="friend")
        s6_c0 = APIClient()
        s6_c0.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.get(user=s6_users[0]).key}")
        s6_c1 = APIClient()
        s6_c1.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.get(user=s6_users[1]).key}")
        resign_res = s6_c1.post(f"/api/games/matches/{s6_match.id}/resign/", {}, format="json", HTTP_HOST="localhost")
        assert resign_res.status_code == 200, resign_res.data
        req_res = s6_c0.post(
            f"/api/games/matches/{s6_match.id}/rematch/",
            {"action": "request"},
            format="json",
            HTTP_HOST="localhost",
        )
        assert req_res.status_code == 200, req_res.data

        # 4 concurrent OS processes accept the pending rematch simultaneously
        rematch_results = _spawn_workers(
            script_path,
            "rematch_accept",
            db_path,
            mode_upper,
            [(str(s6_match.id), s6_users[1].username) for _ in range(4)],
        )
        assert all(r["code"] == 200 for r in rematch_results), f"[{mode_upper}] Rematch accept errors: {rematch_results}"
        rematch_ids = {r["match_id"] for r in rematch_results}
        assert len(rematch_ids) == 1, f"[{mode_upper}] Expected exactly 1 resulting rematch id, got {rematch_ids}"
        resulting_id = next(iter(rematch_ids))
        assert resulting_id and resulting_id != str(s6_match.id)
        s6_user_ids = {s6_users[0].id, s6_users[1].id}
        s6_total_matches = sum(
            1 for m in GameMatch.objects.all() if {m.player1_id, m.player2_id} == s6_user_ids
        )
        assert s6_total_matches == 2, f"[{mode_upper}] Expected original + 1 rematch = 2 matches, got {s6_total_matches}"

        # Scenario 7: Concurrent tournament registration (3 OS processes racing for 2 remaining slots)
        s7_users = _create_isolated_users("s7_tourney", 4)
        tour = Tournament.objects.create(
            title=f"Concurrency Cup {mode_upper}",
            format="single_elimination",
            visibility="public",
            max_participants=3,
            host=s7_users[0],
        )
        TournamentParticipant.objects.create(tournament=tour, user=s7_users[0], seed=1)
        t_results = _spawn_workers(
            script_path,
            "tournament_join",
            db_path,
            mode_upper,
            [(str(tour.id), s7_users[i].username) for i in (1, 2, 3)],
        )
        t_codes = [r["code"] for r in t_results]
        assert t_codes.count(200) == 2, f"[{mode_upper}] Expected 2 tournament joins accepted, got {t_results}"
        assert t_codes.count(409) == 1, f"[{mode_upper}] Expected 1 full-tournament rejection (409), got {t_results}"
        assert TournamentParticipant.objects.filter(tournament=tour).count() == 3

        print(
            f"[SQLite {mode_upper}] ALL 7 MULTI-PROCESS CONCURRENCY SCENARIOS PASSED: "
            "move-race (1/4 ok, 3x409), quick-play (2/2 unique matches), active-match-guard (recovered + 1 QP), "
            "multi-tab (1 ticket, 0 self-pair), room-join/host-migration/auto-start (1/4 join, 1 match), "
            "rematch-accept (1 unique rematch), tournament-join (2/3 ok, 1x409)."
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="PathClash multi-process SQLite concurrency suite")
    parser.add_argument(
        "--journal-mode",
        choices=["wal", "delete", "both"],
        default="both",
        help="SQLite journal mode(s) to verify",
    )
    args = parser.parse_args()
    modes = ["WAL", "DELETE"] if args.journal_mode == "both" else [args.journal_mode.upper()]
    for m in modes:
        run_suite_for_journal_mode(m)


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--worker":
        _run_worker(
            sys.argv[2],
            sys.argv[3],
            sys.argv[4],
            sys.argv[5],
            sys.argv[6],
            float(sys.argv[7]),
        )
    else:
        main()
