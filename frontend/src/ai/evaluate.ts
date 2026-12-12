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
 * Captures turn, active pawn positions, remaining walls, and sorted wall placements.
 */
export function hashGameState(state: GameState): string {
  const pPart = state.players
    .map((p) => `${p.eliminated ? 'X' : 'A'}:${p.position.row},${p.position.col},${p.wallsRemaining}`)
    .join('|');
  const wPart = state.walls
    .map((w) => `${w.row},${w.col},${w.orientation}`)
    .sort()
    .join(';');
  return `${state.currentPlayerIndex}#${pPart}#${wPart}`;
}

/**
 * Heuristic evaluation from the perspective of `perspectivePlayerId`.
 * Evaluates shortest paths, urgent opponent threats, wall conservation,
 * mobility (forward movement flexibility), and endgame race dynamics.
 */
export function evaluateState(state: GameState, perspectivePlayerId: number): number {
  if (state.status === 'finished') {
    if (state.winnerId === perspectivePlayerId) return 10000 - state.ply;
    if (state.winnerId !== null) return -10000 + state.ply;
    return 0;
  }

  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const me = state.players[perspectivePlayerId];
  if (!me || me.eliminated) return -9999;

  const myDist = shortestPathDistance(me.position, me.goalEdge, state.boardSize, horizontal, vertical);
  if (myDist === 0) return 10000 - state.ply;
  if (myDist === -1) return -9999;

  let bestOppDist = Infinity;
  let oppWalls = 0;
  let activeOppCount = 0;

  for (const p of state.players) {
    if (p.id === perspectivePlayerId || p.eliminated) continue;
    activeOppCount++;
    const d = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (d === 0) return -10000 + state.ply;
    if (d !== -1 && d < bestOppDist) {
      bestOppDist = d;
    }
    oppWalls += p.wallsRemaining;
  }

  if (activeOppCount === 0) return 10000 - state.ply;
  const avgOppWalls = oppWalls / activeOppCount;

  // 1. Shortest-path race differential (higher weight in endgame)
  const endgameBoost = myDist <= 3 || bestOppDist <= 3 ? 24 : 19;
  const pathDiff = (bestOppDist - myDist) * endgameBoost;

  // 2. Urgent threat penalty when opponent is 1-2 steps from goal
  let threatAdjust = 0;
  if (bestOppDist === 1 && state.currentPlayerIndex !== perspectivePlayerId) {
    threatAdjust -= 120;
  } else if (bestOppDist <= 2 && myDist > bestOppDist) {
    threatAdjust -= 18;
  }
  if (myDist === 1 && state.currentPlayerIndex === perspectivePlayerId) {
    threatAdjust += 120;
  }

  // 3. Wall inventory conservation (worth more early/midgame, prevents wasteful placements)
  const wallValue = myDist <= 2 && bestOppDist > myDist ? 3.5 : 6.2;
  const wallDiff = (me.wallsRemaining - avgOppWalls) * wallValue;

  // 4. Mobility & forward flexibility (prefer positions with multiple legal options)
  const myMobility = getLegalPawnMoves(state, perspectivePlayerId).length;
  const mobilityBonus = Math.min(myMobility, 4) * 0.9;

  // 5. Tempo & mild center-file preference
  const tempo = state.currentPlayerIndex === perspectivePlayerId ? 3.0 : -3.0;
  const centerBonus =
    (Math.floor(state.boardSize / 2) - Math.abs(me.position.col - Math.floor(state.boardSize / 2))) *
    0.35;

  return pathDiff + threatAdjust + wallDiff + mobilityBonus + tempo + centerBonus;
}

/**
 * Generates high-value candidate moves (all legal pawn moves + focused tactical walls).
 * Targets the closest active (non-eliminated) opponent in both 2P and 4P modes,
 * and filters out ineffective walls that do not meaningfully improve the path race.
 */
export function generateCandidateMoves(state: GameState, maxWalls = 16): MoveAction[] {
  const moves: MoveAction[] = [];
  const currentId = state.currentPlayerIndex;
  const currentPlayer = state.players[currentId];
  if (!currentPlayer || currentPlayer.eliminated) return moves;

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

  // Immediate winning pawn move: never waste time or walls
  if (scoredPawns.length > 0 && scoredPawns[0].dist === 0) {
    return [moves[0]];
  }

  if (currentPlayer.wallsRemaining <= 0 || maxWalls <= 0) {
    return moves;
  }

  // Find the closest active (non-eliminated) opponent
  let closestOpp = null;
  let baseOppDist = Infinity;
  for (const p of state.players) {
    if (p.id === currentId || p.eliminated) continue;
    const d = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (d !== -1 && d < baseOppDist) {
      baseOppDist = d;
      closestOpp = p;
    }
  }

  const baseMyDist = shortestPathDistance(
    currentPlayer.position,
    currentPlayer.goalEdge,
    state.boardSize,
    horizontal,
    vertical
  );

  // In a clear winning sprint with no opponent threat, conserve walls
  if (baseMyDist <= 2 && baseOppDist >= baseMyDist + 2) {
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

  for (const p of state.players) {
    if (p.eliminated) continue;
    addNearCell(p.position.row, p.position.col, p.id === currentId ? 1 : 2);
  }

  if (closestOpp) {
    const oppPath = findShortestPath(
      closestOpp.position,
      closestOpp.goalEdge,
      state.boardSize,
      state.walls
    );
    for (let i = 0; i < Math.min(5, oppPath.path.length); i++) {
      addNearCell(oppPath.path[i].row, oppPath.path[i].col, 1);
    }
  }

  for (const w of state.walls) {
    addNearCell(w.row, w.col, 1);
  }

  const scoredWalls: Array<{ row: number; col: number; orientation: WallOrientation; gain: number }> = [];

  for (const key of candidateKeys) {
    const wr = Math.floor(key / dim);
    const wc = key % dim;
    for (const orientation of ['H', 'V'] as const) {
      const check = validateWallPlacement(state, { row: wr, col: wc, orientation }, currentId);
      if (!check.valid) continue;

      if (orientation === 'H') horizontal[key] = 1;
      else vertical[key] = 1;

      const newMyDist = shortestPathDistance(
        currentPlayer.position,
        currentPlayer.goalEdge,
        state.boardSize,
        horizontal,
        vertical
      );
      const newOppDist = closestOpp
        ? shortestPathDistance(closestOpp.position, closestOpp.goalEdge, state.boardSize, horizontal, vertical)
        : 0;

      if (orientation === 'H') horizontal[key] = 0;
      else vertical[key] = 0;

      const oppDelta = newOppDist - baseOppDist;
      const myDelta = newMyDist - baseMyDist;
      const gain = oppDelta * 2.4 - myDelta * 2.6;

      // Only consider walls that genuinely slow the opponent without hurting us more
      if (oppDelta >= 1 && gain >= 1.5) {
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
