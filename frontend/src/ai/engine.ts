import {
  applyMove,
  buildWallLookup,
  getLegalPawnMoves,
  shortestPathDistance,
  validateMove,
} from '../game-engine';
import type { GameState, MoveAction } from '../game-engine/types';
import { evaluateState, generateCandidateMoves, hashGameState } from './evaluate';
import type { AIDifficulty, AIResult } from './types';

interface TTEntry {
  depth: number;
  score: number;
  flag: 'EXACT' | 'LOWER' | 'UPPER';
  bestMove?: MoveAction;
}

class SearchContext {
  nodes = 0;
  deadline = Infinity;
  aborted = false;
  tt = new Map<string, TTEntry>();

  isTimedOut(): boolean {
    if (this.nodes % 64 === 0 && performance.now() >= this.deadline) {
      this.aborted = true;
    }
    return this.aborted;
  }
}

function sameMove(a: MoveAction | undefined, b: MoveAction): boolean {
  if (!a || a.type !== b.type) return false;
  if (a.type === 'pawn' && b.type === 'pawn') {
    return a.to.row === b.to.row && a.to.col === b.to.col;
  }
  if (a.type === 'wall' && b.type === 'wall') {
    return (
      a.wall.row === b.wall.row &&
      a.wall.col === b.wall.col &&
      a.wall.orientation === b.wall.orientation
    );
  }
  return false;
}

function alphaBeta(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizingPlayerId: number,
  ctx: SearchContext,
  useTT: boolean,
  maxWallsPerNode: number
): { score: number; bestMove?: MoveAction } {
  ctx.nodes++;
  if (ctx.isTimedOut()) {
    return { score: evaluateState(state, maximizingPlayerId) };
  }

  if (depth === 0 || state.status === 'finished') {
    return { score: evaluateState(state, maximizingPlayerId) };
  }

  const origAlpha = alpha;
  const origBeta = beta;
  const key = useTT ? hashGameState(state) : '';
  let ttBestMove: MoveAction | undefined;

  if (useTT) {
    const entry = ctx.tt.get(key);
    if (entry) {
      ttBestMove = entry.bestMove;
      if (entry.depth >= depth) {
        if (entry.flag === 'EXACT') return { score: entry.score, bestMove: entry.bestMove };
        if (entry.flag === 'LOWER') alpha = Math.max(alpha, entry.score);
        else if (entry.flag === 'UPPER') beta = Math.min(beta, entry.score);
        if (alpha >= beta) return { score: entry.score, bestMove: entry.bestMove };
      }
    }
  }

  const candidates = generateCandidateMoves(state, maxWallsPerNode);
  if (candidates.length === 0) {
    return { score: evaluateState(state, maximizingPlayerId) };
  }

  // PV move ordering: try transposition table best move first
  if (ttBestMove) {
    const idx = candidates.findIndex((m) => sameMove(ttBestMove, m));
    if (idx > 0) {
      const [pv] = candidates.splice(idx, 1);
      candidates.unshift(pv);
    }
  }

  const isMaximizing = state.currentPlayerIndex === maximizingPlayerId;
  let bestMove = candidates[0];
  let bestScore = isMaximizing ? -Infinity : Infinity;

  for (const move of candidates) {
    const nextState = applyMove(state, move, 0);
    const { score } = alphaBeta(
      nextState,
      depth - 1,
      alpha,
      beta,
      maximizingPlayerId,
      ctx,
      useTT,
      Math.max(4, maxWallsPerNode - 4)
    );

    if (ctx.aborted) break;

    if (isMaximizing) {
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
      alpha = Math.max(alpha, bestScore);
    } else {
      if (score < bestScore) {
        bestScore = score;
        bestMove = move;
      }
      beta = Math.min(beta, bestScore);
    }

    if (beta <= alpha) break;
  }

  if (useTT && !ctx.aborted) {
    let flag: 'EXACT' | 'LOWER' | 'UPPER' = 'EXACT';
    if (bestScore <= origAlpha) flag = 'UPPER';
    else if (bestScore >= origBeta) flag = 'LOWER';

    if (ctx.tt.size > 25000) {
      ctx.tt.clear();
    }
    ctx.tt.set(key, { depth, score: bestScore, flag, bestMove });
  }

  return { score: bestScore, bestMove };
}

function chooseBeginnerMove(state: GameState): MoveAction {
  const legalPawns = getLegalPawnMoves(state);
  const currentPlayer = state.players[state.currentPlayerIndex];
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);

  // 75% chance to take a forward-ish pawn move, 25% chance to pick a random legal move or wall
  if (legalPawns.length > 0 && (Math.random() < 0.78 || currentPlayer.wallsRemaining === 0)) {
    const sorted = [...legalPawns].sort(
      (a, b) =>
        shortestPathDistance(a, currentPlayer.goalEdge, state.boardSize, horizontal, vertical) -
        shortestPathDistance(b, currentPlayer.goalEdge, state.boardSize, horizontal, vertical)
    );
    const pickIdx = Math.random() < 0.6 ? 0 : Math.floor(Math.random() * sorted.length);
    return { type: 'pawn', to: sorted[pickIdx] };
  }

  const candidates = generateCandidateMoves(state, 6);
  const walls = candidates.filter((m) => m.type === 'wall');
  if (walls.length > 0 && Math.random() < 0.5) {
    return walls[Math.floor(Math.random() * walls.length)];
  }
  return { type: 'pawn', to: legalPawns[Math.floor(Math.random() * legalPawns.length)] };
}

function chooseCasualMove(state: GameState): { move: MoveAction; score: number } {
  const currentId = state.currentPlayerIndex;
  const currentPlayer = state.players[currentId];
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const myDist = shortestPathDistance(
    currentPlayer.position,
    currentPlayer.goalEdge,
    state.boardSize,
    horizontal,
    vertical
  );

  const opp = state.players.find((p) => p.id !== currentId);
  const oppDist = opp
    ? shortestPathDistance(opp.position, opp.goalEdge, state.boardSize, horizontal, vertical)
    : Infinity;

  const candidates = generateCandidateMoves(state, 8);
  // If opponent is closer and we have walls, consider the top wall if it creates >= 2 step swing
  if (oppDist <= myDist && currentPlayer.wallsRemaining > 0) {
    const bestWall = candidates.find((m) => m.type === 'wall');
    if (bestWall) {
      const nextState = applyMove(state, bestWall, 0);
      const score = evaluateState(nextState, currentId);
      const pawnMove = candidates.find((m) => m.type === 'pawn')!;
      const pawnScore = evaluateState(applyMove(state, pawnMove, 0), currentId);
      if (score > pawnScore + 4) {
        return { move: bestWall, score };
      }
    }
  }

  // Otherwise follow shortest path
  const bestPawn = candidates.find((m) => m.type === 'pawn')!;
  return { move: bestPawn, score: evaluateState(applyMove(state, bestPawn, 0), currentId) };
}

/**
 * Computes a guaranteed-legal AI move for the given difficulty level.
 */
export function computeAIMove(
  state: GameState,
  difficulty: AIDifficulty,
  requestId = 'sync',
  timeBudgetMs = 1100
): AIResult {
  const start = performance.now();
  const currentId = state.currentPlayerIndex;

  let chosenMove: MoveAction | undefined;
  let depthReached = 1;
  let nodesEvaluated = 1;
  let evaluation = 0;

  if (difficulty === 'beginner') {
    chosenMove = chooseBeginnerMove(state);
    evaluation = evaluateState(applyMove(state, chosenMove, 0), currentId);
  } else if (difficulty === 'casual') {
    const res = chooseCasualMove(state);
    chosenMove = res.move;
    evaluation = res.score;
  } else if (difficulty === 'intermediate') {
    const ctx = new SearchContext();
    ctx.deadline = start + Math.min(timeBudgetMs, 450);
    const res = alphaBeta(state, 2, -Infinity, Infinity, currentId, ctx, false, 10);
    chosenMove = res.bestMove;
    evaluation = res.score;
    depthReached = 2;
    nodesEvaluated = ctx.nodes;
  } else if (difficulty === 'advanced') {
    const ctx = new SearchContext();
    ctx.deadline = start + Math.min(timeBudgetMs, 850);
    const res = alphaBeta(state, 3, -Infinity, Infinity, currentId, ctx, false, 12);
    chosenMove = res.bestMove;
    evaluation = res.score;
    depthReached = 3;
    nodesEvaluated = ctx.nodes;
  } else {
    // Expert: Iterative deepening + Transposition Table + time budget
    const ctx = new SearchContext();
    ctx.deadline = start + timeBudgetMs;
    const maxDepth = 4;

    for (let depth = 1; depth <= maxDepth; depth++) {
      const res = alphaBeta(state, depth, -Infinity, Infinity, currentId, ctx, true, 16);
      if (ctx.aborted) break;
      if (res.bestMove) {
        chosenMove = res.bestMove;
        evaluation = res.score;
        depthReached = depth;
      }
      if (Math.abs(evaluation) > 9000) break; // Forced win/loss found
    }
    nodesEvaluated = ctx.nodes;
  }

  // Final safety net: guarantee the returned move is strictly legal
  if (!chosenMove || !validateMove(state, chosenMove).valid) {
    const legalPawns = getLegalPawnMoves(state);
    if (legalPawns.length === 0) {
      throw new Error('No legal moves available for AI.');
    }
    chosenMove = { type: 'pawn', to: legalPawns[0] };
  }

  return {
    requestId,
    move: chosenMove,
    depthReached,
    nodesEvaluated,
    evaluation,
    elapsedMs: Math.round(performance.now() - start),
  };
}
