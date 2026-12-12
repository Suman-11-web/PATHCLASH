"""Multi-process SQLite concurrency verification for PathClash.

Spawns separate OS worker processes via subprocess.Popen hitting the same file-backed
SQLite WAL database simultaneously (using a synchronized timestamp gate) to verify:
1. 4 concurrent OS processes submitting moves at the same ply produce exactly 1 accepted
   move (200), 3 conflict rejections (409), 0 duplicate plies, and 0 unhandled lock errors.
2. 4 concurrent OS processes joining Quick Play matchmaking produce exactly 2 unique
   matches with zero duplicate pairings.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def _setup_django_with_db(db_path: str) -> None:
    backend_dir = str(Path(__file__).resolve().parents[2])
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.drf_cfg"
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


def _run_worker(mode: str, db_path: str, arg1: str, arg2: str, start_ts: float) -> None:
    _setup_django_with_db(db_path)
    from django.contrib.auth import get_user_model

    User = get_user_model()
    if mode == "move":
        from apps.games.services import apply_authoritative_move

        match_id, username = arg1, arg2
        user = User.objects.get(username=username)
        _wait_until(start_ts)
        _, err, code = apply_authoritative_move(
            match_id=match_id,
            user=user,
            action={"type": "pawn", "to": {"row": 7, "col": 4}},
            expected_version=1,
        )
        print(json.dumps({"code": code, "error": err}))
    elif mode == "queue":
        from rest_framework.authtoken.models import Token
        from rest_framework.test import APIClient

        username = arg1
        user = User.objects.get(username=username)
        token = Token.objects.get(user=user)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        _wait_until(start_ts)
        res = client.post(
            "/api/matchmaking/queue/",
            {"mode": "quick", "time_control_sec": 300, "increment_sec": 3},
            format="json",
            HTTP_HOST="localhost",
        )
        print(json.dumps({"code": res.status_code, "match_id": res.data.get("ticket", {}).get("match_id")}))
    elif mode == "tournament_join":
        from rest_framework.authtoken.models import Token
        from rest_framework.test import APIClient

        tid, username = arg1, arg2
        user = User.objects.get(username=username)
        token = Token.objects.get(user=user)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        _wait_until(start_ts)
        res = client.post(f"/api/tournaments/{tid}/join/", {}, format="json", HTTP_HOST="localhost")
        print(json.dumps({"code": res.status_code}))


def run_multiprocess_verification() -> None:
    script_path = str(Path(__file__).resolve())
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = os.path.join(tmpdir, "concurrency_test.sqlite3")
        _setup_django_with_db(db_path)

        from django.contrib.auth import get_user_model
        from django.core.management import call_command
        from django.db import connections
        from rest_framework.authtoken.models import Token
        from apps.accounts.models import PlayerProfile
        from apps.games.models import GameMatch, GameMove
        from apps.games.services import create_match_from_players

        call_command("migrate", verbosity=0)

        User = get_user_model()
        users = []
        for idx in range(4):
            u = User.objects.create_user(username=f"mp_user_{idx}", password="Password123!")
            PlayerProfile.objects.create(user=u, display_name=f"MP User {idx}", is_guest=False)
            Token.objects.create(user=u)
            users.append(u)

        # Test 1: 4 separate OS processes concurrently submitting the exact same move
        match = create_match_from_players(users[0], users[1], mode="ranked")
        connections.close_all()

        start_ts = time.time() + 1.2
        procs = [
            subprocess.Popen(
                [sys.executable, script_path, "--worker", "move", db_path, str(match.id), "mp_user_0", str(start_ts)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            for _ in range(4)
        ]
        results = []
        for p in procs:
            out, err = p.communicate(timeout=25)
            assert p.returncode == 0, f"Move worker failed ({p.returncode}): {err}"
            results.append(json.loads(out.strip().splitlines()[-1]))

        codes = [r["code"] for r in results]
        assert codes.count(200) == 1, f"Expected exactly 1 accepted move, got {results}"
        assert codes.count(409) == 3, f"Expected 3 conflict rejections, got {results}"
        assert GameMove.objects.filter(match_id=match.id).count() == 1
        refreshed = GameMatch.objects.get(id=match.id)
        assert refreshed.state_version == 2

        # Test 2: 4 separate OS processes concurrently joining Quick Play matchmaking
        connections.close_all()
        start_ts2 = time.time() + 1.2
        procs2 = [
            subprocess.Popen(
                [sys.executable, script_path, "--worker", "queue", db_path, f"mp_user_{i}", "_", str(start_ts2)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            for i in range(4)
        ]
        mm_results = []
        for p in procs2:
            out, err = p.communicate(timeout=25)
            assert p.returncode == 0, f"Queue worker failed ({p.returncode}): {err}"
            mm_results.append(json.loads(out.strip().splitlines()[-1]))

        assert all(r["code"] == 201 for r in mm_results), f"Matchmaking errors: {mm_results}"
        quick_matches = list(GameMatch.objects.filter(mode="quick"))
        assert len(quick_matches) == 2, f"Expected 2 unique matches for 4 players, got {len(quick_matches)}"
        paired_ids = {m.player1_id for m in quick_matches} | {m.player2_id for m in quick_matches}
        assert len(paired_ids) == 4, "All 4 players must be uniquely paired without duplicates"

        # Test 3: 3 separate OS processes racing for 2 remaining tournament slots (max_participants=3)
        from apps.tournaments.models import Tournament, TournamentParticipant

        tour = Tournament.objects.create(
            title="Concurrency Cup",
            format="single_elimination",
            visibility="public",
            max_participants=3,
            host=users[0],
        )
        TournamentParticipant.objects.create(tournament=tour, user=users[0], seed=1)
        connections.close_all()

        start_ts3 = time.time() + 1.2
        procs3 = [
            subprocess.Popen(
                [sys.executable, script_path, "--worker", "tournament_join", db_path, str(tour.id), f"mp_user_{i}", str(start_ts3)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            for i in (1, 2, 3)
        ]
        t_results = []
        for p in procs3:
            out, err = p.communicate(timeout=25)
            assert p.returncode == 0, f"Tournament worker failed ({p.returncode}): {err}"
            t_results.append(json.loads(out.strip().splitlines()[-1]))

        t_codes = [r["code"] for r in t_results]
        assert t_codes.count(200) == 2, f"Expected 2 tournament joins accepted, got {t_results}"
        assert t_codes.count(409) == 1, f"Expected 1 full-tournament rejection (409), got {t_results}"
        assert TournamentParticipant.objects.filter(tournament=tour).count() == 3

        print(
            "MULTI-PROCESS SQLITE CONCURRENCY PASSED: "
            "1/4 concurrent moves accepted (3 rejected 409), "
            "2/2 unique matches paired, "
            "2/3 concurrent tournament joins accepted (1 full 409) across separate OS worker processes."
        )


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "--worker":
        _run_worker(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5], float(sys.argv[6]))
    else:
        run_multiprocess_verification()
