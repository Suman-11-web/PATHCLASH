"""Engine-validated tactical puzzle catalog and deterministic seeder."""

from __future__ import annotations

from typing import Any, Dict, List

from apps.games.engine import apply_move
from apps.games.services import dict_to_engine_state
from .models import Puzzle


def _make_state(
    p0_pos: tuple[int, int],
    p1_pos: tuple[int, int],
    p0_walls: int,
    p1_walls: int,
    walls: List[Dict[str, Any]],
    board_size: int = 9,
) -> Dict[str, Any]:
    return {
        "boardSize": board_size,
        "players": [
            {
                "id": 0,
                "name": "You",
                "position": {"row": p0_pos[0], "col": p0_pos[1]},
                "goalEdge": "TOP",
                "wallsRemaining": p0_walls,
                "color": "#8B5CF6",
            },
            {
                "id": 1,
                "name": "Defender",
                "position": {"row": p1_pos[0], "col": p1_pos[1]},
                "goalEdge": "BOTTOM",
                "wallsRemaining": p1_walls,
                "color": "#22D3EE",
            },
        ],
        "walls": walls,
        "currentPlayerIndex": 0,
        "status": "playing",
        "winnerId": None,
        "winReason": None,
        "ply": 0,
    }


CURATED_PUZZLES: List[Dict[str, Any]] = [
    {
        "slug": "sprint-finish",
        "title": "Sprint to the Top",
        "description": "Both players are one move from victory. Find the winning move right now.",
        "difficulty": "beginner",
        "category": "best_move",
        "rating": 900,
        "order_index": 1,
        "initial_state_json": _make_state((1, 4), (7, 4), 3, 3, []),
        "solution_moves": [{"type": "pawn", "to": {"row": 0, "col": 4}}],
        "opponent_replies": [],
        "hint": "You are one square away from the top goal row. Move straight up to e9.",
        "explanation": "Advancing directly to e9 reaches your TOP goal edge immediately before your opponent can finish on e1.",
    },
    {
        "slug": "leapfrog-victory",
        "title": "Leapfrog Victory",
        "description": "Your opponent stands directly in your path. Use the face-to-face jump rule to win in one move.",
        "difficulty": "beginner",
        "category": "best_move",
        "rating": 1000,
        "order_index": 2,
        "initial_state_json": _make_state((2, 4), (1, 4), 4, 4, []),
        "solution_moves": [{"type": "pawn", "to": {"row": 0, "col": 4}}],
        "opponent_replies": [],
        "hint": "When facing an adjacent opponent with no wall behind them, you can jump straight over them.",
        "explanation": "Jumping directly over the opponent on e8 lands you on e9, winning the game in a single tempo.",
    },
    {
        "slug": "diagonal-sidestep",
        "title": "The Blocked Jump",
        "description": "A horizontal wall blocks a straight jump and a vertical wall seals the right lane. Find the only legal diagonal jump.",
        "difficulty": "casual",
        "category": "best_move",
        "rating": 1150,
        "order_index": 3,
        "initial_state_json": _make_state(
            (2, 4),
            (1, 4),
            2,
            2,
            [
                {"row": 0, "col": 4, "orientation": "H", "placedBy": 1},
                {"row": 1, "col": 4, "orientation": "V", "placedBy": 1},
            ],
        ),
        "solution_moves": [{"type": "pawn", "to": {"row": 1, "col": 3}}],
        "opponent_replies": [],
        "hint": "Because a wall blocks the square behind your opponent and another blocks the right side, jump diagonally left to d8.",
        "explanation": "Diagonal sidesteps unlock whenever a straight jump is blocked by a wall or board edge. Stepping to d8 puts you one square from victory.",
    },
    {
        "slug": "door-slam-barrier",
        "title": "Slam the Gate",
        "description": "Your opponent threatens to win on the very next turn. Place one wall to link the barricade and seize the race.",
        "difficulty": "casual",
        "category": "wall_tactics",
        "rating": 1250,
        "order_index": 4,
        "initial_state_json": _make_state(
            (2, 4),
            (7, 4),
            2,
            1,
            [
                {"row": 7, "col": 2, "orientation": "H", "placedBy": 0},
                {"row": 7, "col": 6, "orientation": "H", "placedBy": 0},
            ],
        ),
        "solution_moves": [{"type": "wall", "wall": {"row": 7, "col": 4, "orientation": "H"}}],
        "opponent_replies": [],
        "hint": "Drop a horizontal wall right across e1/f1 (row 7, col 4) to connect the existing side barriers.",
        "explanation": "Placing a horizontal wall at e1h links the left and right barricades into a 6-column wall, adding 4 extra steps to your opponent's route while keeping a legal path open.",
    },
    {
        "slug": "corridor-seal",
        "title": "Extend the Barricade",
        "description": "Your opponent is about to slip around the right edge of your horizontal wall. Seal the lane cleanly.",
        "difficulty": "intermediate",
        "category": "wall_tactics",
        "rating": 1380,
        "order_index": 5,
        "initial_state_json": _make_state(
            (3, 4),
            (6, 4),
            3,
            2,
            [
                {"row": 6, "col": 3, "orientation": "H", "placedBy": 0},
                {"row": 5, "col": 2, "orientation": "V", "placedBy": 0},
            ],
        ),
        "solution_moves": [{"type": "wall", "wall": {"row": 6, "col": 5, "orientation": "H"}}],
        "opponent_replies": [],
        "hint": "Place a horizontal wall immediately to the right of the existing horizontal barrier at f2h.",
        "explanation": "Extending the horizontal barrier to f2h forces your opponent all the way to the h-file before they can descend, flipping the race decisively in your favor.",
    },
    {
        "slug": "fork-the-gate",
        "title": "Block, Then Sprint",
        "description": "A 3-move tactical sequence: stop your opponent's immediate win first, then sprint home while they are out of walls.",
        "difficulty": "intermediate",
        "category": "multi_move",
        "rating": 1480,
        "order_index": 6,
        "initial_state_json": _make_state(
            (2, 4),
            (7, 4),
            1,
            0,
            [
                {"row": 7, "col": 2, "orientation": "H", "placedBy": 0},
                {"row": 7, "col": 6, "orientation": "H", "placedBy": 0},
            ],
        ),
        "solution_moves": [
            {"type": "wall", "wall": {"row": 7, "col": 4, "orientation": "H"}},
            {"type": "pawn", "to": {"row": 1, "col": 4}},
            {"type": "pawn", "to": {"row": 0, "col": 4}},
        ],
        "opponent_replies": [
            {"type": "pawn", "to": {"row": 7, "col": 3}},
            {"type": "pawn", "to": {"row": 7, "col": 2}},
        ],
        "hint": "First block the winning square with a horizontal wall at e1h, then advance straight up e8 and e9.",
        "explanation": "Moving your pawn first would lose immediately to e1. By dropping e1h first, you gain the two tempos needed to march straight to e9.",
    },
    {
        "slug": "vertical-detour",
        "title": "Cut Off the Exit",
        "description": "Your opponent sits behind a wide horizontal wall and plans to escape right. Use a single vertical wall to force a long detour.",
        "difficulty": "advanced",
        "category": "wall_tactics",
        "rating": 1620,
        "order_index": 7,
        "initial_state_json": _make_state(
            (3, 2),
            (5, 4),
            2,
            1,
            [
                {"row": 5, "col": 3, "orientation": "H", "placedBy": 0},
                {"row": 5, "col": 5, "orientation": "H", "placedBy": 0},
            ],
        ),
        "solution_moves": [{"type": "wall", "wall": {"row": 4, "col": 4, "orientation": "V"}}],
        "opponent_replies": [],
        "hint": "Place a vertical wall directly to the right of your opponent (row 4, col 4) so they cannot step toward the right gap.",
        "explanation": "A vertical wall at e4v severs the short right-hand exit, forcing your opponent to backtrack all the way around the left end of the barricade.",
    },
    {
        "slug": "grandmaster-labyrinth",
        "title": "The Labyrinth Pivot",
        "description": "Expert 3-move combination: trap your opponent on the wrong side of the horizontal wall, then pivot around your own obstacle.",
        "difficulty": "expert",
        "category": "multi_move",
        "rating": 1780,
        "order_index": 8,
        "initial_state_json": _make_state(
            (2, 5),
            (6, 4),
            2,
            0,
            [
                {"row": 1, "col": 4, "orientation": "H", "placedBy": 1},
                {"row": 6, "col": 3, "orientation": "H", "placedBy": 0},
                {"row": 6, "col": 5, "orientation": "H", "placedBy": 0},
            ],
        ),
        "solution_moves": [
            {"type": "wall", "wall": {"row": 5, "col": 4, "orientation": "V"}},
            {"type": "pawn", "to": {"row": 2, "col": 6}},
            {"type": "pawn", "to": {"row": 1, "col": 6}},
        ],
        "opponent_replies": [
            {"type": "pawn", "to": {"row": 6, "col": 3}},
            {"type": "pawn", "to": {"row": 6, "col": 2}},
        ],
        "hint": "First sever their right-hand escape with a vertical wall at e3v, then step right to g7 and up to g8.",
        "explanation": "Cutting off the opponent's right exit with e3v costs them extra tempos, giving you time to swing cleanly around the f8 obstacle to g8.",
    },
]


def validate_puzzle_definition(puzzle_def: Dict[str, Any]) -> None:
    """Strictly validates that every puzzle's solution & reply sequence is 100% legal in the game engine."""
    state = dict_to_engine_state(puzzle_def["initial_state_json"])
    solutions = puzzle_def["solution_moves"]
    replies = puzzle_def.get("opponent_replies", [])

    if not solutions:
        raise ValueError(f"Puzzle '{puzzle_def['slug']}' has no solution moves.")

    for idx, move in enumerate(solutions):
        state = apply_move(state, move)
        if idx < len(replies) and state.status == "playing":
            state = apply_move(state, replies[idx])


def ensure_puzzles_seeded() -> int:
    """Idempotently validates and seeds the curated puzzle catalog."""
    created_or_updated = 0
    for item in CURATED_PUZZLES:
        validate_puzzle_definition(item)
        Puzzle.objects.update_or_create(
            slug=item["slug"],
            defaults={
                "title": item["title"],
                "description": item["description"],
                "difficulty": item["difficulty"],
                "category": item["category"],
                "rating": item["rating"],
                "order_index": item["order_index"],
                "initial_state_json": item["initial_state_json"],
                "solution_moves": item["solution_moves"],
                "opponent_replies": item["opponent_replies"],
                "hint": item["hint"],
                "explanation": item["explanation"],
            },
        )
        created_or_updated += 1
    return created_or_updated
