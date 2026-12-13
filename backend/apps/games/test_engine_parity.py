"""Verify Python game engine parity against shared JSON rule fixtures."""

import json
import unittest
from pathlib import Path

try:
    from apps.games.engine import (
        GameState,
        PlayerState,
        Position,
        Wall,
        apply_move,
        build_wall_sets,
        get_legal_pawn_moves,
        shortest_path_distance,
        validate_wall_placement,
    )
except ImportError:
    from engine import (  # type: ignore[no-redef]
        GameState,
        PlayerState,
        Position,
        Wall,
        apply_move,
        build_wall_sets,
        get_legal_pawn_moves,
        shortest_path_distance,
        validate_wall_placement,
    )

FIXTURE_PATH = (
    Path(__file__).resolve().parents[3] / "shared" / "game-rule-fixtures" / "standard_rules.json"
)


class EngineParityTest(unittest.TestCase):
    def test_shared_rule_fixtures(self) -> None:
        data = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
        for case in data["cases"]:
            with self.subTest(case=case["id"]):
                players = tuple(
                    PlayerState(
                        id=p["id"],
                        position=Position(p["position"]["row"], p["position"]["col"]),
                        goal_edge=p["goalEdge"],
                        walls_remaining=p["wallsRemaining"],
                        name=f"P{p['id'] + 1}",
                    )
                    for p in case["players"]
                )
                walls = tuple(
                    Wall(w["row"], w["col"], w["orientation"]) for w in case.get("walls", [])
                )
                state = GameState(
                    board_size=case["boardSize"],
                    players=players,
                    walls=walls,
                    current_player_index=case["currentPlayerIndex"],
                )

                if "expectedLegalPawnMoves" in case:
                    actual = {(m.row, m.col) for m in get_legal_pawn_moves(state)}
                    expected = {(m["row"], m["col"]) for m in case["expectedLegalPawnMoves"]}
                    self.assertEqual(actual, expected)

                if "expectedShortestDistances" in case:
                    h, v = build_wall_sets(state.walls)
                    actual_dists = [
                        shortest_path_distance(p.position, p.goal_edge, state.board_size, h, v)
                        for p in state.players
                    ]
                    self.assertEqual(actual_dists, case["expectedShortestDistances"])

                for check in case.get("wallChecks", []):
                    w = check["wall"]
                    res = validate_wall_placement(state, Wall(w["row"], w["col"], w["orientation"]))
                    self.assertEqual(res.valid, check["expectedValid"])
                    if "expectedCode" in check:
                        self.assertEqual(res.code, check["expectedCode"])

                if "applyAction" in case:
                    next_state = apply_move(state, case["applyAction"])
                    self.assertEqual(next_state.status, case["expectedStatus"])
                    self.assertEqual(next_state.winner_id, case["expectedWinnerId"])
                    self.assertEqual(next_state.win_reason, case["expectedWinReason"])

    def test_four_player_rule_fixtures(self) -> None:
        four_p_path = FIXTURE_PATH.parent / "four_player_rules.json"
        data = json.loads(four_p_path.read_text(encoding="utf-8"))
        for case in data["cases"]:
            with self.subTest(case=case["id"]):
                players = tuple(
                    PlayerState(
                        id=p["id"],
                        position=Position(p["row"], p["col"]),
                        goal_edge=p["goalEdge"],
                        walls_remaining=p["wallsRemaining"],
                        name=f"P{p['id'] + 1}",
                        eliminated=bool(p.get("eliminated", False)),
                    )
                    for p in case["players"]
                )
                walls = tuple(
                    Wall(w["row"], w["col"], w["orientation"]) for w in case.get("walls", [])
                )
                state = GameState(
                    board_size=case["boardSize"],
                    players=players,
                    walls=walls,
                    current_player_index=case["currentPlayerIndex"],
                )

                if "expectedLegalPawnMoves" in case:
                    actual = {(m.row, m.col) for m in get_legal_pawn_moves(state)}
                    expected = {(m["row"], m["col"]) for m in case["expectedLegalPawnMoves"]}
                    self.assertEqual(actual, expected)

                if "wallTest" in case:
                    w = case["wallTest"]["wall"]
                    res = validate_wall_placement(state, Wall(w["row"], w["col"], w["orientation"]))
                    self.assertEqual(res.valid, case["wallTest"]["expectedValid"])
                    if "expectedCode" in case["wallTest"]:
                        self.assertEqual(res.code, case["wallTest"]["expectedCode"])

    def test_exhaustive_edge_cases_and_randomized_playouts(self) -> None:
        import random

        try:
            from apps.games.engine import eliminate_player
        except ImportError:
            from engine import eliminate_player  # type: ignore[no-redef]

        # 1. Blocked jump -> diagonal jump; wall blocks diagonal on one side -> single diagonal
        s = GameState(
            board_size=9,
            players=(
                PlayerState(0, Position(4, 4), "TOP", 5, "P1"),
                PlayerState(1, Position(3, 4), "BOTTOM", 5, "P2"),
            ),
            walls=(Wall(2, 4, "H"), Wall(3, 4, "V")),
            current_player_index=0,
        )
        legal = {(m.row, m.col) for m in get_legal_pawn_moves(s)}
        self.assertIn((3, 3), legal)      # left diagonal allowed
        self.assertNotIn((3, 5), legal)   # right diagonal blocked by V wall at (3,4)
        self.assertNotIn((2, 4), legal)   # straight jump blocked by H wall at (2,4)

        # 2. Invalid action never mutates state
        before_walls = s.walls
        before_ply = s.ply
        with self.assertRaises(ValueError):
            apply_move(s, {"type": "wall", "wall": {"row": 2, "col": 4, "orientation": "V"}})
        self.assertEqual(s.walls, before_walls)
        self.assertEqual(s.ply, before_ply)

        # 3. Inventory depletion rejects wall placement
        depleted = GameState(
            board_size=7,
            players=(
                PlayerState(0, Position(6, 3), "TOP", 0, "P1"),
                PlayerState(1, Position(0, 3), "BOTTOM", 4, "P2"),
            ),
            walls=(),
            current_player_index=0,
        )
        res = validate_wall_placement(depleted, Wall(3, 3, "H"))
        self.assertFalse(res.valid)

        # 4. 4P elimination skips eliminated player and ends when 1 remains
        s4 = GameState(
            board_size=9,
            players=(
                PlayerState(0, Position(8, 4), "TOP", 5, "S"),
                PlayerState(1, Position(0, 4), "BOTTOM", 5, "N"),
                PlayerState(2, Position(4, 0), "RIGHT", 5, "W"),
                PlayerState(3, Position(4, 8), "LEFT", 5, "E"),
            ),
            walls=(),
            current_player_index=0,
        )
        s4 = eliminate_player(s4, 1, "resignation")
        s4 = apply_move(s4, {"type": "pawn", "to": {"row": 7, "col": 4}})
        self.assertEqual(s4.current_player_index, 2)  # skipped eliminated seat 1

        # 5. Deterministic randomized playouts across 7x7, 9x9, 11x11 verify path preservation
        rng = random.Random(20261212)
        for bsize in (7, 9, 11):
            mid = bsize // 2
            st = GameState(
                board_size=bsize,
                players=(
                    PlayerState(0, Position(bsize - 1, mid), "TOP", 5, "P1"),
                    PlayerState(1, Position(0, mid), "BOTTOM", 5, "P2"),
                ),
                walls=(),
                current_player_index=0,
            )
            for _ in range(24):
                if st.status != "playing":
                    break
                moves = get_legal_pawn_moves(st)
                self.assertTrue(len(moves) > 0)
                pick = rng.choice(moves)
                st = apply_move(st, {"type": "pawn", "to": {"row": pick.row, "col": pick.col}})
                h, v = build_wall_sets(st.walls)
                for p in st.players:
                    self.assertGreaterEqual(
                        shortest_path_distance(p.position, p.goal_edge, bsize, h, v), 0
                    )


if __name__ == "__main__":
    unittest.main()
