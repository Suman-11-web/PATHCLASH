import {
  buildWallLookup,
  computeZobristHash,
  findShortestPath,
  getLegalPawnMoves,
  shortestPathDistance,
  validateWallPlacement,
} from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';
import type { BotPersonality } from './types';

export interface EvaluationWeights {
  pathDiffMidgame: number;
  pathDiffEndgame: number;
  urgentOppOneStep: number;
  urgentOppTwoSteps: number;
  immediateWinOneStep: number;
  wallValueMidgame: number;
  wallValueEndgame: number;
  mobilityBonus: number;
  jumpBonus: number;
  chokePenalty: number;
  tempoBonus: number;
  centerBonus: number;
  multiplayerSecondaryThreat: number;
}

export const DEFAULT_EVALUATION_WEIGHTS: EvaluationWeights = {
  pathDiffMidgame: 19.5,
  pathDiffEndgame: 25.0,
  urgentOppOneStep: 130,
  urgentOppTwoSteps: 20,
  immediateWinOneStep: 130,
  wallValueMidgame: 6.4,
  wallValueEndgame: 3.4,
  mobilityBonus: 1.0,
  jumpBonus: 2.2,
  chokePenalty: 3.2,
  tempoBonus: 3.2,
  centerBonus: 0.4,
  multiplayerSecondaryThreat: 3.0,
};

export const PERSONALITY_WEIGHTS: Record<BotPersonality, EvaluationWeights> = {
  balanced: DEFAULT_EVALUATION_WEIGHTS,
  sprinter: {
    ...DEFAULT_EVALUATION_WEIGHTS,
    pathDiffMidgame: 26.0,
    pathDiffEndgame: 33.0,
    wallValueMidgame: 11.5,
    wallValueEndgame: 6.0,
    tempoBonus: 4.8,
    centerBonus: 0.9,
  },
  architect: {
    ...DEFAULT_EVALUATION_WEIGHTS,
    pathDiffMidgame: 17.0,
    pathDiffEndgame: 23.0,
    wallValueMidgame: 2.6,
    wallValueEndgame: 1.8,
    chokePenalty: 5.8,
    urgentOppTwoSteps: 28,
  },
  tactician: {
    ...DEFAULT_EVALUATION_WEIGHTS,
    pathDiffMidgame: 20.5,
    pathDiffEndgame: 30.0,
    urgentOppOneStep: 160,
    urgentOppTwoSteps: 34,
    immediateWinOneStep: 160,
    mobilityBonus: 1.8,
    jumpBonus: 4.2,
    chokePenalty: 4.4,
    tempoBonus: 4.0,
  },
};

export function getPersonalityWeights(personality: BotPersonality = 'balanced'): EvaluationWeights {
  return PERSONALITY_WEIGHTS[personality] ?? DEFAULT_EVALUATION_WEIGHTS;
}

/**
 * Fast deterministic Zobrist key for transposition table caching.
 */
export function hashGameState(state: GameState): string {
  return computeZobristHash(state).toString(36);
}

/**
 * Multi-factor heuristic evaluation from `perspectivePlayerId`'s viewpoint.
 * Evaluates shortest paths, path differential, endgame race urgency, wall conservation,
 * mobility, jump opportunities, corridor choke points, center control, tempo,
 * and multi-player secondary threat balance.
 */
export function evaluateState(
  state: GameState,
  perspectivePlayerId: number,
  weights: EvaluationWeights = DEFAULT_EVALUATION_WEIGHTS
): number {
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
  let secondOppDist = Infinity;
  let oppWalls = 0;
  let activeOppCount = 0;

  for (const p of state.players) {
    if (p.id === perspectivePlayerId || p.eliminated) continue;
    activeOppCount++;
    const d = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (d === 0) return -10000 + state.ply;
    if (d !== -1) {
      if (d < bestOppDist) {
        secondOppDist = bestOppDist;
        bestOppDist = d;
      } else if (d < secondOppDist) {
        secondOppDist = d;
      }
    }
    oppWalls += p.wallsRemaining;
  }

  if (activeOppCount === 0) return 10000 - state.ply;
  const avgOppWalls = oppWalls / activeOppCount;

  // 1. Shortest-path race differential (escalates in endgame)
  const isEndgame = myDist <= 3 || bestOppDist <= 3;
  const pathWeight = isEndgame ? weights.pathDiffEndgame : weights.pathDiffMidgame;
  const pathDiff = (bestOppDist - myDist) * pathWeight;

  // 2. Urgent threat & immediate win detection
  let threatAdjust = 0;
  if (bestOppDist === 1 && state.currentPlayerIndex !== perspectivePlayerId) {
    threatAdjust -= weights.urgentOppOneStep;
  } else if (bestOppDist <= 2 && myDist > bestOppDist) {
    threatAdjust -= weights.urgentOppTwoSteps;
  }
  if (myDist === 1 && state.currentPlayerIndex === perspectivePlayerId) {
    threatAdjust += weights.immediateWinOneStep;
  }

  // 3. Secondary opponent pressure in 4-player games
  let multiThreat = 0;
  if (activeOppCount > 1 && secondOppDist < Infinity && secondOppDist <= 3) {
    multiThreat -= (4 - secondOppDist) * weights.multiplayerSecondaryThreat;
  }

  // 4. Wall inventory conservation
  const wallValue = myDist <= 2 && bestOppDist > myDist ? weights.wallValueEndgame : weights.wallValueMidgame;
  const wallDiff = (me.wallsRemaining - avgOppWalls) * wallValue;

  // 5. Mobility, jump opportunities, and choke-point penalty
  const myMoves = getLegalPawnMoves(state, perspectivePlayerId);
  const mobilityScore = Math.min(myMoves.length, 4) * weights.mobilityBonus;
  const hasJump = myMoves.some(
    (m) => Math.abs(m.row - me.position.row) + Math.abs(m.col - me.position.col) === 2
  );
  const jumpScore = hasJump ? weights.jumpBonus : 0;
  const chokeScore = myMoves.length <= 1 ? -weights.chokePenalty : 0;

  // 6. Tempo & corridor center control
  const tempo = state.currentPlayerIndex === perspectivePlayerId ? weights.tempoBonus : -weights.tempoBonus;
  const centerIdx = Math.floor(state.boardSize / 2);
  const axisCoord =
    me.goalEdge === 'TOP' || me.goalEdge === 'BOTTOM' ? me.position.col : me.position.row;
  const centerScore = (centerIdx - Math.abs(axisCoord - centerIdx)) * weights.centerBonus;

  return (
    pathDiff +
    threatAdjust +
    multiThreat +
    wallDiff +
    mobilityScore +
    jumpScore +
    chokeScore +
    tempo +
    centerScore
  );
}

/**
 * Generates high-value candidate moves (all legal pawn moves + focused tactical walls).
 * Targets the closest active (non-eliminated) opponent in both 2P and 4P modes,
 * and filters out ineffective walls that do not meaningfully improve the path race.
 */
export function generateCandidateMoves(
  state: GameState,
  maxWalls = 16,
  personality: BotPersonality = 'balanced'
): MoveAction[] {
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

  const effectiveMaxWalls =
    personality === 'sprinter'
      ? Math.min(maxWalls, 4)
      : personality === 'architect'
        ? Math.min(maxWalls + 4, 20)
        : maxWalls;

  if (currentPlayer.wallsRemaining <= 0 || effectiveMaxWalls <= 0) {
    return moves;
  }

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
      const gain = oppDelta * 2.5 - myDelta * 2.6;
      const minGain = personality === 'sprinter' ? 3.2 : personality === 'architect' ? 0.8 : 1.5;

      if (oppDelta >= 1 && gain >= minGain) {
        scoredWalls.push({ row: wr, col: wc, orientation, gain });
      }
    }
  }

  scoredWalls.sort((a, b) => b.gain - a.gain);

  for (let i = 0; i < Math.min(effectiveMaxWalls, scoredWalls.length); i++) {
    const sw = scoredWalls[i];
    moves.push({
      type: 'wall',
      wall: { row: sw.row, col: sw.col, orientation: sw.orientation },
    });
  }

  return moves;
}
