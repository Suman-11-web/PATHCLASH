import {
  buildWallLookup,
  findShortestPath,
  getLegalPawnMoves,
  shortestPathDistance,
  validateWallPlacement,
} from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';

/**
 * Deterministic string key for transposition table caching.
 * Captures turn, all pawn positions, remaining walls, and sorted wall placements.
 */
export function hashGameState(state: GameState): string {
  const pPart = state.players
    .map((p) => `${p.position.row},${p.position.col},${p.wallsRemaining}`)
    .join('|');
  const wPart = state.walls
    .map((w) => `${w.row},${w.col},${w.orientation}`)
    .sort()
    .join(';');
  return `${state.currentPlayerIndex}#${pPart}#${wPart}`;
}

/**
 * Heuristic evaluation from the perspective of `perspectivePlayerId`.
 * Positive = advantage for perspectivePlayerId.
 */
export function evaluateState(state: GameState, perspectivePlayerId: number): number {
  if (state.status === 'finished') {
    if (state.winnerId === perspectivePlayerId) return 10000 - state.ply;
    if (state.winnerId !== null) return -10000 + state.ply;
    return 0;
  }

  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const me = state.players[perspectivePlayerId];
  const myDist = shortestPathDistance(me.position, me.goalEdge, state.boardSize, horizontal, vertical);

  if (myDist === 0) return 10000 - state.ply;
  if (myDist === -1) return -9999;

  let bestOppDist = Infinity;
  let oppWalls = 0;
  for (const p of state.players) {
    if (p.id === perspectivePlayerId) continue;
    const d = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (d === 0) return -10000 + state.ply;
    if (d !== -1 && d < bestOppDist) {
      bestOppDist = d;
    }
    oppWalls += p.wallsRemaining;
  }

  const avgOppWalls = oppWalls / Math.max(1, state.players.length - 1);

  // Core Quoridor heuristic:
  // - Shortest path differential is king (worth ~18 pts per step)
  // - Remaining wall inventory advantage (worth ~5.5 pts per wall, slightly less late-game)
  // - Small tempo bonus if it's our turn
  // - Mild center-file preference when distances are tied
  const pathDiff = (bestOppDist - myDist) * 18;
  const wallDiff = (me.wallsRemaining - avgOppWalls) * 5.5;
  const tempo = state.currentPlayerIndex === perspectivePlayerId ? 2.5 : -2.5;
  const centerBonus = (Math.floor(state.boardSize / 2) - Math.abs(me.position.col - Math.floor(state.boardSize / 2))) * 0.35;

  return pathDiff + wallDiff + tempo + centerBonus;
}

/**
 * Generates high-value candidate moves (all legal pawn moves + focused tactical walls).
 * Full 9x9 board has up to 128 wall slots, so pruning walls to those near players,
 * existing walls, or the opponent's shortest path makes Alpha-Beta 10x faster with
 * virtually zero tactical loss.
 */
export function generateCandidateMoves(
  state: GameState,
  maxWalls = 16
): MoveAction[] {
  const moves: MoveAction[] = [];
  const currentId = state.currentPlayerIndex;
  const currentPlayer = state.players[currentId];

  // 1. All legal pawn moves (ordered by shortest distance to goal)
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const legalPawns = getLegalPawnMoves(state, currentId);

  const scoredPawns = legalPawns
    .map((pos) => ({
      pos,
      dist: shortestPathDistance(pos, currentPlayer.goalEdge, state.boardSize, horizontal, vertical),
    }))
    .sort((a, b) => a.dist - b.dist);

  for (const sp of scoredPawns) {
    moves.push({ type: 'pawn', to: sp.pos });
  }

  // 2. Tactical candidate walls (if player still has walls)
  if (currentPlayer.wallsRemaining <= 0 || maxWalls <= 0) {
    return moves;
  }

  const dim = state.boardSize - 1;
  const candidateKeys = new Set<number>();

  const addNearCell = (r: number, c: number, radius: number) => {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const wr = r + dr;
        const wc = c + dc;
        if (wr >= 0 && wr < dim && wc >= 0 && wc < dim) {
          candidateKeys.add(wr * dim + wc);
        }
      }
    }
  };

  // Focus around all players (especially opponents)
  for (const p of state.players) {
    addNearCell(p.position.row, p.position.col, p.id === currentId ? 1 : 2);
  }

  // Focus along the closest opponent's shortest path
  const opponent = state.players.find((p) => p.id !== currentId);
  if (opponent) {
    const oppPath = findShortestPath(opponent.position, opponent.goalEdge, state.boardSize, state.walls);
    for (let i = 0; i < Math.min(4, oppPath.path.length); i++) {
      addNearCell(oppPath.path[i].row, oppPath.path[i].col, 1);
    }
  }

  // Focus adjacent to existing walls to extend barricades
  for (const w of state.walls) {
    addNearCell(w.row, w.col, 1);
  }

  // Score candidate walls by immediate path-length delta so we keep the strongest ones
  const baseMyDist = shortestPathDistance(
    currentPlayer.position,
    currentPlayer.goalEdge,
    state.boardSize,
    horizontal,
    vertical
  );
  const baseOppDist = opponent
    ? shortestPathDistance(opponent.position, opponent.goalEdge, state.boardSize, horizontal, vertical)
    : 0;

  const scoredWalls: Array<{ row: number; col: number; orientation: WallOrientation; gain: number }> = [];

  for (const key of candidateKeys) {
    const wr = Math.floor(key / dim);
    const wc = key % dim;
    for (const orientation of ['H', 'V'] as const) {
      const check = validateWallPlacement(state, { row: wr, col: wc, orientation }, currentId);
      if (!check.valid) continue;

      // Temporarily mark wall to measure immediate impact
      if (orientation === 'H') horizontal[key] = 1;
      else vertical[key] = 1;

      const newMyDist = shortestPathDistance(
        currentPlayer.position,
        currentPlayer.goalEdge,
        state.boardSize,
        horizontal,
        vertical
      );
      const newOppDist = opponent
        ? shortestPathDistance(opponent.position, opponent.goalEdge, state.boardSize, horizontal, vertical)
        : 0;

      if (orientation === 'H') horizontal[key] = 0;
      else vertical[key] = 0;

      const oppDelta = newOppDist - baseOppDist;
      const myDelta = newMyDist - baseMyDist;
      const gain = oppDelta * 2 - myDelta * 2.2;

      if (gain > 0) {
        scoredWalls.push({ row: wr, col: wc, orientation, gain });
      }
    }
  }

  scoredWalls.sort((a, b) => b.gain - a.gain);

  for (let i = 0; i < Math.min(maxWalls, scoredWalls.length); i++) {
    const sw = scoredWalls[i];
    moves.push({
      type: 'wall',
      wall: { row: sw.row, col: sw.col, orientation: sw.orientation },
    });
  }

  return moves;
}
