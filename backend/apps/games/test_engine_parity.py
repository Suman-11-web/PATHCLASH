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


if __name__ == "__main__":
    unittest.main()
