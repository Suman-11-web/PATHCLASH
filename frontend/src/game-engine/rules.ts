import {
  buildWallLookup,
  isGoalPosition,
  isWallBlockingStep,
  shortestPathDistance,
} from './board';
import type {
  BoardSize,
  GameConfig,
  GameState,
  MoveAction,
  MoveRecord,
  PlayerState,
  Position,
  ValidationResult,
  Wall,
  WallOrientation,
} from './types';

export const DEFAULT_PLAYER_COLORS = ['#8B5CF6', '#22D3EE', '#F59E0B', '#EC4899'];

export function createInitialState(config: Partial<GameConfig> = {}): GameState {
  const boardSize: BoardSize = config.boardSize ?? 9;
  const playerCount: 2 | 4 = config.playerCount ?? 2;
  const defaultWalls = playerCount === 4 ? 5 : boardSize === 7 ? 8 : boardSize === 11 ? 12 : 10;
  const wallsPerPlayer = config.wallsPerPlayer ?? defaultWalls;
  const mid = Math.floor(boardSize / 2);

  const names = config.playerNames ?? (playerCount === 2 ? ['Player 1', 'Player 2'] : ['South', 'North', 'West', 'East']);
  const colors = config.playerColors ?? DEFAULT_PLAYER_COLORS;

  const players: PlayerState[] = [
    {
      id: 0,
      name: names[0] ?? 'Player 1',
      position: { row: boardSize - 1, col: mid },
      goalEdge: 'TOP',
      wallsRemaining: wallsPerPlayer,
      color: colors[0] ?? DEFAULT_PLAYER_COLORS[0],
    },
    {
      id: 1,
      name: names[1] ?? 'Player 2',
      position: { row: 0, col: mid },
      goalEdge: 'BOTTOM',
      wallsRemaining: wallsPerPlayer,
      color: colors[1] ?? DEFAULT_PLAYER_COLORS[1],
    },
  ];

  if (playerCount === 4) {
    players.push(
      {
        id: 2,
        name: names[2] ?? 'West',
        position: { row: mid, col: 0 },
        goalEdge: 'RIGHT',
        wallsRemaining: wallsPerPlayer,
        color: colors[2] ?? DEFAULT_PLAYER_COLORS[2],
      },
      {
        id: 3,
        name: names[3] ?? 'East',
        position: { row: mid, col: boardSize - 1 },
        goalEdge: 'LEFT',
        wallsRemaining: wallsPerPlayer,
        color: colors[3] ?? DEFAULT_PLAYER_COLORS[3],
      }
    );
  }

  return {
    boardSize,
    players,
    walls: [],
    currentPlayerIndex: 0,
    status: 'playing',
    winnerId: null,
    winReason: null,
    moveHistory: [],
    ply: 0,
  };
}

export function positionToNotation(pos: Position, boardSize: number): string {
  const file = String.fromCharCode(97 + pos.col); // a, b, c...
  const rank = boardSize - pos.row;
  return `${file}${rank}`;
}

export function wallToNotation(
  wall: { row: number; col: number; orientation: WallOrientation },
  boardSize: number
): string {
  const file = String.fromCharCode(97 + wall.col);
  const rank = boardSize - 1 - wall.row;
  return `${file}${rank}${wall.orientation.toLowerCase()}`;
}

export function moveToNotation(action: MoveAction, boardSize: number): string {
  if (action.type === 'pawn') {
    return positionToNotation(action.to, boardSize);
  }
  return wallToNotation(action.wall, boardSize);
}

/**
 * Returns all legal destination squares for the specified player (defaults to current player).
 * Implements orthogonal movement, straight opponent jump, and diagonal side-step when
 * straight jump is blocked by a wall, board edge, or another pawn.
 */
export function getLegalPawnMoves(state: GameState, playerId = state.currentPlayerIndex): Position[] {
  if (state.status !== 'playing') return [];

  const player = state.players[playerId];
  if (!player || player.eliminated) return [];

  const { boardSize, walls, players } = state;
  const { horizontal, vertical } = buildWallLookup(walls, boardSize);

  const isOccupied = (r: number, c: number): boolean =>
    players.some((p) => p.id !== playerId && !p.eliminated && p.position.row === r && p.position.col === c);

  const inBounds = (r: number, c: number): boolean =>
    r >= 0 && r < boardSize && c >= 0 && c < boardSize;

  const { row: r, col: c } = player.position;
  const moves: Position[] = [];
  const seen = new Set<number>();
  const addMove = (mr: number, mc: number) => {
    const key = mr * boardSize + mc;
    if (!seen.has(key)) {
      seen.add(key);
      moves.push({ row: mr, col: mc });
    }
  };

  const dirs: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  for (const [dr, dc] of dirs) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (isWallBlockingStep(r, c, nr, nc, boardSize, horizontal, vertical)) continue;

    if (!isOccupied(nr, nc)) {
      addMove(nr, nc);
      continue;
    }

    // Opponent pawn is directly adjacent at (nr, nc). Try straight jump first.
    const jr = nr + dr;
    const jc = nc + dc;
    const canStraightJump =
      inBounds(jr, jc) &&
      !isWallBlockingStep(nr, nc, jr, jc, boardSize, horizontal, vertical) &&
      !isOccupied(jr, jc);

    if (canStraightJump) {
      addMove(jr, jc);
    } else {
      // Straight jump blocked by wall, edge, or 3rd pawn -> allow unobstructed perpendicular side-steps
      const perpDirs: readonly [number, number][] =
        dr !== 0
          ? [
              [0, -1],
              [0, 1],
            ]
          : [
              [-1, 0],
              [1, 0],
            ];

      for (const [pdr, pdc] of perpDirs) {
        const sr = nr + pdr;
        const sc = nc + pdc;
        if (!inBounds(sr, sc)) continue;
        if (isWallBlockingStep(nr, nc, sr, sc, boardSize, horizontal, vertical)) continue;
        if (isOccupied(sr, sc)) continue;
        addMove(sr, sc);
      }
    }
  }

  return moves;
}

export function validateWallPlacement(
  state: GameState,
  wall: { row: number; col: number; orientation: WallOrientation },
  playerId = state.currentPlayerIndex
): ValidationResult {
  if (state.status !== 'playing') {
    return { valid: false, code: 'GAME_OVER', reason: 'The match has already ended.' };
  }

  const player = state.players[playerId];
  if (!player || player.wallsRemaining <= 0) {
    return { valid: false, code: 'NO_WALLS_LEFT', reason: 'You have no walls remaining.' };
  }

  const dim = state.boardSize - 1;
  if (wall.row < 0 || wall.row >= dim || wall.col < 0 || wall.col >= dim) {
    return { valid: false, code: 'OUT_OF_BOUNDS', reason: 'Wall position is outside the board.' };
  }

  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const idx = wall.row * dim + wall.col;

  if (wall.orientation === 'H') {
    if (vertical[idx] === 1) {
      return { valid: false, code: 'WALL_CROSSING', reason: 'Wall cannot cross an existing vertical wall.' };
    }
    const leftOverlap = wall.col - 1 >= 0 && horizontal[wall.row * dim + (wall.col - 1)] === 1;
    const rightOverlap = wall.col + 1 < dim && horizontal[wall.row * dim + (wall.col + 1)] === 1;
    if (horizontal[idx] === 1 || leftOverlap || rightOverlap) {
      return { valid: false, code: 'WALL_OVERLAP', reason: 'Wall overlaps an existing horizontal wall.' };
    }
    horizontal[idx] = 1;
  } else {
    if (horizontal[idx] === 1) {
      return { valid: false, code: 'WALL_CROSSING', reason: 'Wall cannot cross an existing horizontal wall.' };
    }
    const topOverlap = wall.row - 1 >= 0 && vertical[(wall.row - 1) * dim + wall.col] === 1;
    const bottomOverlap = wall.row + 1 < dim && vertical[(wall.row + 1) * dim + wall.col] === 1;
    if (vertical[idx] === 1 || topOverlap || bottomOverlap) {
      return { valid: false, code: 'WALL_OVERLAP', reason: 'Wall overlaps an existing vertical wall.' };
    }
    vertical[idx] = 1;
  }

  // BFS path preservation check for EVERY active (non-eliminated) player
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.eliminated) continue;
    const dist = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (dist === -1) {
      return {
        valid: false,
        code: 'BLOCKS_PATH',
        reason: `Illegal wall: it completely blocks ${p.name}'s path to their goal.`,
      };
    }
  }

  return { valid: true };
}

export function validateMove(state: GameState, action: MoveAction): ValidationResult {
  if (state.status !== 'playing') {
    return { valid: false, code: 'GAME_OVER', reason: 'The match has already ended.' };
  }

  if (action.type === 'pawn') {
    const { row, col } = action.to;
    if (row < 0 || row >= state.boardSize || col < 0 || col >= state.boardSize) {
      return { valid: false, code: 'OUT_OF_BOUNDS', reason: 'Target square is outside the board.' };
    }
    const legalMoves = getLegalPawnMoves(state, state.currentPlayerIndex);
    const found = legalMoves.some((m) => m.row === row && m.col === col);
    if (!found) {
      return { valid: false, code: 'INVALID_PAWN_MOVE', reason: 'Illegal pawn move.' };
    }
    return { valid: true };
  }

  return validateWallPlacement(state, action.wall, state.currentPlayerIndex);
}

/**
 * Enumerates all legal wall placements for the current player.
 */
export function getLegalWallPlacements(
  state: GameState,
  playerId = state.currentPlayerIndex
): Array<{ row: number; col: number; orientation: WallOrientation }> {
  if (state.status !== 'playing') return [];
  const player = state.players[playerId];
  if (!player || player.wallsRemaining <= 0) return [];

  const dim = state.boardSize - 1;
  const results: Array<{ row: number; col: number; orientation: WallOrientation }> = [];
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);

  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      const idx = r * dim + c;

      // Try Horizontal
      if (
        horizontal[idx] === 0 &&
        vertical[idx] === 0 &&
        (c === 0 || horizontal[r * dim + (c - 1)] === 0) &&
        (c === dim - 1 || horizontal[r * dim + (c + 1)] === 0)
      ) {
        horizontal[idx] = 1;
        let allReachable = true;
        for (let i = 0; i < state.players.length; i++) {
          const p = state.players[i];
          if (p.eliminated) continue;
          if (shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical) === -1) {
            allReachable = false;
            break;
          }
        }
        horizontal[idx] = 0;
        if (allReachable) {
          results.push({ row: r, col: c, orientation: 'H' });
        }
      }

      // Try Vertical
      if (
        vertical[idx] === 0 &&
        horizontal[idx] === 0 &&
        (r === 0 || vertical[(r - 1) * dim + c] === 0) &&
        (r === dim - 1 || vertical[(r + 1) * dim + c] === 0)
      ) {
        vertical[idx] = 1;
        let allReachable = true;
        for (let i = 0; i < state.players.length; i++) {
          const p = state.players[i];
          if (p.eliminated) continue;
          if (shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical) === -1) {
            allReachable = false;
            break;
          }
        }
        vertical[idx] = 0;
        if (allReachable) {
          results.push({ row: r, col: c, orientation: 'V' });
        }
      }
    }
  }

  return results;
}

/**
 * Deterministic immutable state transition. Throws if move is invalid.
 */
export function applyMove(state: GameState, action: MoveAction, timestamp = Date.now()): GameState {
  const validation = validateMove(state, action);
  if (!validation.valid) {
    throw new Error(validation.reason ?? `Invalid move: ${validation.code}`);
  }

  const currentId = state.currentPlayerIndex;
  const currentPlayer = state.players[currentId];
  const notation = moveToNotation(action, state.boardSize);
  const nextPly = state.ply + 1;

  let nextPlayers = state.players;
  let nextWalls = state.walls;
  let status = state.status;
  let winnerId = state.winnerId;
  let winReason = state.winReason;

  const record: MoveRecord = {
    ply: nextPly,
    playerId: currentId,
    action,
    notation,
    timestamp,
  };

  if (action.type === 'pawn') {
    record.previousPosition = { ...currentPlayer.position };
    nextPlayers = state.players.map((p, idx) =>
      idx === currentId ? { ...p, position: { ...action.to } } : p
    );

    if (isGoalPosition(action.to.row, action.to.col, currentPlayer.goalEdge, state.boardSize)) {
      status = 'finished';
      winnerId = currentId;
      winReason = 'goal_reached';
    }
  } else {
    const placedWall: Wall = {
      row: action.wall.row,
      col: action.wall.col,
      orientation: action.wall.orientation,
      placedBy: currentId,
    };
    nextWalls = [...state.walls, placedWall];
    nextPlayers = state.players.map((p, idx) =>
      idx === currentId ? { ...p, wallsRemaining: p.wallsRemaining - 1 } : p
    );
  }

  let nextPlayerIndex = currentId;
  if (status !== 'finished') {
    for (let step = 1; step <= nextPlayers.length; step++) {
      const cand = (currentId + step) % nextPlayers.length;
      if (!nextPlayers[cand].eliminated) {
        nextPlayerIndex = cand;
        break;
      }
    }
  }

  return {
    ...state,
    players: nextPlayers,
    walls: nextWalls,
    currentPlayerIndex: nextPlayerIndex,
    status,
    winnerId,
    winReason,
    moveHistory: [...state.moveHistory, record],
    ply: nextPly,
  };
}

/**
 * Undoes the last `steps` plies cleanly without external snapshot bloat.
 */
export function undoMoves(state: GameState, steps = 1): GameState {
  if (steps <= 0 || state.moveHistory.length === 0) return state;

  let current = state;
  const actualSteps = Math.min(steps, state.moveHistory.length);

  for (let i = 0; i < actualSteps; i++) {
    const lastRecord = current.moveHistory[current.moveHistory.length - 1];
    const remainingHistory = current.moveHistory.slice(0, -1);

    let nextPlayers = current.players;
    let nextWalls = current.walls;

    if (lastRecord.action.type === 'pawn' && lastRecord.previousPosition) {
      nextPlayers = current.players.map((p) =>
        p.id === lastRecord.playerId ? { ...p, position: { ...lastRecord.previousPosition! } } : p
      );
    } else if (lastRecord.action.type === 'wall') {
      nextWalls = current.walls.slice(0, -1);
      nextPlayers = current.players.map((p) =>
        p.id === lastRecord.playerId ? { ...p, wallsRemaining: p.wallsRemaining + 1 } : p
      );
    }

    current = {
      ...current,
      players: nextPlayers,
      walls: nextWalls,
      currentPlayerIndex: lastRecord.playerId,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: remainingHistory,
      ply: remainingHistory.length,
    };
  }

  return current;
}

export function eliminatePlayer(
  state: GameState,
  eliminatedPlayerId: number,
  reason: 'resignation' | 'timeout'
): GameState {
  if (state.status !== 'playing') return state;
  const nextPlayers = state.players.map((p) =>
    p.id === eliminatedPlayerId ? { ...p, eliminated: true } : p
  );
  const activePlayers = nextPlayers.filter((p) => !p.eliminated);

  if (activePlayers.length <= 1) {
    return {
      ...state,
      players: nextPlayers,
      status: 'finished',
      winnerId: activePlayers[0]?.id ?? null,
      winReason: reason,
    };
  }

  let nextPlayerIndex = state.currentPlayerIndex;
  if (state.currentPlayerIndex === eliminatedPlayerId) {
    for (let step = 1; step <= nextPlayers.length; step++) {
      const cand = (eliminatedPlayerId + step) % nextPlayers.length;
      if (!nextPlayers[cand].eliminated) {
        nextPlayerIndex = cand;
        break;
      }
    }
  }

  return {
    ...state,
    players: nextPlayers,
    currentPlayerIndex: nextPlayerIndex,
  };
}

export function resignGame(state: GameState, resigningPlayerId: number): GameState {
  return eliminatePlayer(state, resigningPlayerId, 'resignation');
}

export function agreeDraw(state: GameState): GameState {
  if (state.status !== 'playing') return state;
  return {
    ...state,
    status: 'finished',
    winnerId: null,
    winReason: 'draw_agreement',
  };
}

export function timeoutPlayer(state: GameState, timedOutPlayerId: number): GameState {
  return eliminatePlayer(state, timedOutPlayerId, 'timeout');
}

/**
 * Helper to compute shortest path distances for all players in the current state.
 */
export function getAllShortestDistances(state: GameState): number[] {
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  return state.players.map((p) =>
    shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical)
  );
}
