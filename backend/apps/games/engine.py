"""Authoritative Python PathClash game engine.

Designed to be 100% rule-identical to frontend/src/game-engine/ and verified
against shared/game-rule-fixtures/standard_rules.json.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Dict, List, Literal, Optional, Sequence, Tuple

GoalEdge = Literal["TOP", "BOTTOM", "LEFT", "RIGHT"]
WallOrientation = Literal["H", "V"]


@dataclass(frozen=True)
class Position:
    row: int
    col: int


@dataclass(frozen=True)
class Wall:
    row: int
    col: int
    orientation: WallOrientation
    placed_by: Optional[int] = None


@dataclass(frozen=True)
class PlayerState:
    id: int
    position: Position
    goal_edge: GoalEdge
    walls_remaining: int
    name: str = ""
    eliminated: bool = False


@dataclass(frozen=True)
class ValidationResult:
    valid: bool
    code: Optional[str] = None
    reason: Optional[str] = None


@dataclass(frozen=True)
class GameState:
    board_size: int
    players: Tuple[PlayerState, ...]
    walls: Tuple[Wall, ...] = field(default_factory=tuple)
    current_player_index: int = 0
    status: Literal["playing", "finished"] = "playing"
    winner_id: Optional[int] = None
    win_reason: Optional[str] = None
    ply: int = 0


def build_wall_sets(walls: Sequence[Wall]) -> Tuple[set[Tuple[int, int]], set[Tuple[int, int]]]:
    horizontal: set[Tuple[int, int]] = set()
    vertical: set[Tuple[int, int]] = set()
    for w in walls:
        if w.orientation == "H":
            horizontal.add((w.row, w.col))
        else:
            vertical.add((w.row, w.col))
    return horizontal, vertical


def is_wall_blocking_step(
    from_row: int,
    from_col: int,
    to_row: int,
    to_col: int,
    board_size: int,
    horizontal: set[Tuple[int, int]],
    vertical: set[Tuple[int, int]],
) -> bool:
    dim = board_size - 1
    dr = to_row - from_row
    dc = to_col - from_col

    if dr == -1 and dc == 0:
        wr = to_row
        if wr < 0 or wr >= dim:
            return False
        return (wr, from_col - 1) in horizontal or (wr, from_col) in horizontal

    if dr == 1 and dc == 0:
        wr = from_row
        if wr < 0 or wr >= dim:
            return False
        return (wr, from_col - 1) in horizontal or (wr, from_col) in horizontal

    if dr == 0 and dc == -1:
        wc = to_col
        if wc < 0 or wc >= dim:
            return False
        return (from_row - 1, wc) in vertical or (from_row, wc) in vertical

    if dr == 0 and dc == 1:
        wc = from_col
        if wc < 0 or wc >= dim:
            return False
        return (from_row - 1, wc) in vertical or (from_row, wc) in vertical

    return True


def is_goal_position(row: int, col: int, goal_edge: GoalEdge, board_size: int) -> bool:
    if goal_edge == "TOP":
        return row == 0
    if goal_edge == "BOTTOM":
        return row == board_size - 1
    if goal_edge == "LEFT":
        return col == 0
    return col == board_size - 1


def shortest_path_distance(
    start: Position,
    goal_edge: GoalEdge,
    board_size: int,
    horizontal: set[Tuple[int, int]],
    vertical: set[Tuple[int, int]],
) -> int:
    if is_goal_position(start.row, start.col, goal_edge, board_size):
        return 0

    visited = {(start.row, start.col)}
    queue: deque[Tuple[int, int, int]] = deque([(start.row, start.col, 0)])
    dirs = ((-1, 0), (1, 0), (0, -1), (0, 1))

    while queue:
        r, c, d = queue.popleft()
        for dr, dc in dirs:
            nr, nc = r + dr, c + dc
            if nr < 0 or nr >= board_size or nc < 0 or nc >= board_size:
                continue
            if (nr, nc) in visited:
                continue
            if is_wall_blocking_step(r, c, nr, nc, board_size, horizontal, vertical):
                continue
            if is_goal_position(nr, nc, goal_edge, board_size):
                return d + 1
            visited.add((nr, nc))
            queue.append((nr, nc, d + 1))

    return -1


def get_legal_pawn_moves(state: GameState, player_id: Optional[int] = None) -> List[Position]:
    if state.status != "playing":
        return []
    pid = state.current_player_index if player_id is None else player_id
    player = state.players[pid]
    if player.eliminated:
        return []
    horizontal, vertical = build_wall_sets(state.walls)
    occupied = {(p.position.row, p.position.col) for p in state.players if p.id != pid and not p.eliminated}
    size = state.board_size

    def in_bounds(r: int, c: int) -> bool:
        return 0 <= r < size and 0 <= c < size

    moves: List[Position] = []
    seen: set[Tuple[int, int]] = set()
    r, c = player.position.row, player.position.col

    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        nr, nc = r + dr, c + dc
        if not in_bounds(nr, nc):
            continue
        if is_wall_blocking_step(r, c, nr, nc, size, horizontal, vertical):
            continue

        if (nr, nc) not in occupied:
            if (nr, nc) not in seen:
                seen.add((nr, nc))
                moves.append(Position(nr, nc))
            continue

        jr, jc = nr + dr, nc + dc
        can_straight_jump = (
            in_bounds(jr, jc)
            and not is_wall_blocking_step(nr, nc, jr, jc, size, horizontal, vertical)
            and (jr, jc) not in occupied
        )
        if can_straight_jump:
            if (jr, jc) not in seen:
                seen.add((jr, jc))
                moves.append(Position(jr, jc))
        else:
            perp_dirs = ((0, -1), (0, 1)) if dr != 0 else ((-1, 0), (1, 0))
            for pdr, pdc in perp_dirs:
                sr, sc = nr + pdr, nc + pdc
                if not in_bounds(sr, sc):
                    continue
                if is_wall_blocking_step(nr, nc, sr, sc, size, horizontal, vertical):
                    continue
                if (sr, sc) in occupied:
                    continue
                if (sr, sc) not in seen:
                    seen.add((sr, sc))
                    moves.append(Position(sr, sc))

    return moves


def validate_wall_placement(
    state: GameState, wall: Wall, player_id: Optional[int] = None
) -> ValidationResult:
    if state.status != "playing":
        return ValidationResult(False, "GAME_OVER", "The match has already ended.")

    pid = state.current_player_index if player_id is None else player_id
    player = state.players[pid]
    if player.walls_remaining <= 0:
        return ValidationResult(False, "NO_WALLS_LEFT", "You have no walls remaining.")

    dim = state.board_size - 1
    if not (0 <= wall.row < dim and 0 <= wall.col < dim):
        return ValidationResult(False, "OUT_OF_BOUNDS", "Wall position is outside the board.")

    horizontal, vertical = build_wall_sets(state.walls)
    pos = (wall.row, wall.col)

    if wall.orientation == "H":
        if pos in vertical:
            return ValidationResult(False, "WALL_CROSSING", "Wall cannot cross an existing vertical wall.")
        if pos in horizontal or (wall.row, wall.col - 1) in horizontal or (wall.row, wall.col + 1) in horizontal:
            return ValidationResult(False, "WALL_OVERLAP", "Wall overlaps an existing horizontal wall.")
        horizontal.add(pos)
    else:
        if pos in horizontal:
            return ValidationResult(False, "WALL_CROSSING", "Wall cannot cross an existing horizontal wall.")
        if pos in vertical or (wall.row - 1, wall.col) in vertical or (wall.row + 1, wall.col) in vertical:
            return ValidationResult(False, "WALL_OVERLAP", "Wall overlaps an existing vertical wall.")
        vertical.add(pos)

    for p in state.players:
        if p.eliminated:
            continue
        if shortest_path_distance(p.position, p.goal_edge, state.board_size, horizontal, vertical) == -1:
            return ValidationResult(False, "BLOCKS_PATH", "Illegal wall: blocks all paths to goal.")

    return ValidationResult(True)


def apply_move(state: GameState, action: Dict) -> GameState:
    if state.status != "playing":
        raise ValueError("Game is already finished.")

    pid = state.current_player_index
    current = state.players[pid]
    players_list = list(state.players)
    walls_list = list(state.walls)
    status = state.status
    winner_id = state.winner_id
    win_reason = state.win_reason

    if action["type"] == "pawn":
        to = Position(action["to"]["row"], action["to"]["col"])
        legal = get_legal_pawn_moves(state, pid)
        if to not in legal:
            raise ValueError("Illegal pawn move.")
        players_list[pid] = PlayerState(
            id=current.id,
            position=to,
            goal_edge=current.goal_edge,
            walls_remaining=current.walls_remaining,
            name=current.name,
            eliminated=current.eliminated,
        )
        if is_goal_position(to.row, to.col, current.goal_edge, state.board_size):
            status = "finished"
            winner_id = pid
            win_reason = "goal_reached"
    elif action["type"] == "wall":
        w_data = action["wall"]
        wall = Wall(w_data["row"], w_data["col"], w_data["orientation"], placed_by=pid)
        res = validate_wall_placement(state, wall, pid)
        if not res.valid:
            raise ValueError(res.reason or res.code or "Invalid wall.")
        walls_list.append(wall)
        players_list[pid] = PlayerState(
            id=current.id,
            position=current.position,
            goal_edge=current.goal_edge,
            walls_remaining=current.walls_remaining - 1,
            name=current.name,
            eliminated=current.eliminated,
        )
    else:
        raise ValueError(f"Unknown action type: {action['type']}")

    next_player = pid
    if status != "finished":
        for step in range(1, len(players_list) + 1):
            cand = (pid + step) % len(players_list)
            if not players_list[cand].eliminated:
                next_player = cand
                break
    return GameState(
        board_size=state.board_size,
        players=tuple(players_list),
        walls=tuple(walls_list),
        current_player_index=next_player,
        status=status,
        winner_id=winner_id,
        win_reason=win_reason,
        ply=state.ply + 1,
    )


def eliminate_player(state: GameState, player_id: int, reason: str) -> GameState:
    if state.status != "playing":
        return state
    players_list = [
        PlayerState(
            id=p.id,
            position=p.position,
            goal_edge=p.goal_edge,
            walls_remaining=p.walls_remaining,
            name=p.name,
            eliminated=True if p.id == player_id else p.eliminated,
        )
        for p in state.players
    ]
    active = [p for p in players_list if not p.eliminated]
    if len(active) <= 1:
        return GameState(
            board_size=state.board_size,
            players=tuple(players_list),
            walls=state.walls,
            current_player_index=state.current_player_index,
            status="finished",
            winner_id=active[0].id if active else None,
            win_reason=reason,
            ply=state.ply,
        )
    next_player = state.current_player_index
    if next_player == player_id:
        for step in range(1, len(players_list) + 1):
            cand = (player_id + step) % len(players_list)
            if not players_list[cand].eliminated:
                next_player = cand
                break
    return GameState(
        board_size=state.board_size,
        players=tuple(players_list),
        walls=state.walls,
        current_player_index=next_player,
        status="playing",
        winner_id=None,
        win_reason=None,
        ply=state.ply,
    )
