import {
  applyMove,
  buildWallLookup,
  computeZobristHash,
  getLegalPawnMoves,
  shortestPathDistance,
  validateMove,
} from '../game-engine';
import type { GameState, MoveAction } from '../game-engine/types';
import { evaluateState, generateCandidateMoves, getPersonalityWeights } from './evaluate';
import type { AIDifficulty, AIResult, BotPersonality } from './types';

interface TTEntry {
  depth: number;
  score: number;
  flag: 'EXACT' | 'LOWER' | 'UPPER';
  bestMove?: MoveAction;
}

function moveKey(m: MoveAction): string {
  return m.type === 'pawn' ? `P:${m.to.row},${m.to.col}` : `W:${m.wall.row},${m.wall.col},${m.wall.orientation}`;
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

class SearchContext {
  nodes = 0;
  ttHits = 0;
  deadline = Infinity;
  aborted = false;
  tt = new Map<bigint, TTEntry>();
  killers: Array<[MoveAction | undefined, MoveAction | undefined]> = Array.from(
    { length: 16 },
    () => [undefined, undefined]
  );
  history = new Map<string, number>();

  isTimedOut(): boolean {
    if ((this.nodes & 63) === 0 && performance.now() >= this.deadline) {
      this.aborted = true;
    }
    return this.aborted;
  }

  recordKiller(ply: number, move: MoveAction): void {
    if (ply < 0 || ply >= this.killers.length) return;
    const slot = this.killers[ply];
    if (!sameMove(slot[0], move)) {
      slot[1] = slot[0];
      slot[0] = move;
    }
  }

  recordHistory(move: MoveAction, depth: number): void {
    const k = moveKey(move);
    this.history.set(k, (this.history.get(k) ?? 0) + depth * depth);
  }
}

function orderMoves(
  candidates: MoveAction[],
  ttBestMove: MoveAction | undefined,
  ply: number,
  ctx: SearchContext
): void {
  const killerSlot = ply >= 0 && ply < ctx.killers.length ? ctx.killers[ply] : undefined;
  const k1 = killerSlot?.[0];
  const k2 = killerSlot?.[1];

  const priority = (m: MoveAction, idx: number): number => {
    if (ttBestMove && sameMove(ttBestMove, m)) return 1_000_000;
    if (k1 && sameMove(k1, m)) return 500_000;
    if (k2 && sameMove(k2, m)) return 400_000;
    const hist = ctx.history.get(moveKey(m)) ?? 0;
    return hist * 10 - idx;
  };

  const indexed = candidates.map((m, idx) => ({ m, p: priority(m, idx) }));
  indexed.sort((a, b) => b.p - a.p);
  for (let i = 0; i < indexed.length; i++) {
    candidates[i] = indexed[i].m;
  }
}

function alphaBeta(
  state: GameState,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  maximizingPlayerId: number,
  ctx: SearchContext,
  useTT: boolean,
  maxWallsPerNode: number,
  personality: BotPersonality = 'balanced'
): { score: number; bestMove?: MoveAction } {
  const weights = getPersonalityWeights(personality);
  ctx.nodes++;
  if (ctx.isTimedOut()) {
    return { score: evaluateState(state, maximizingPlayerId, weights) };
  }

  if (depth <= 0 || state.status === 'finished') {
    return { score: evaluateState(state, maximizingPlayerId, weights) };
  }

  const origAlpha = alpha;
  const origBeta = beta;
  const hash = useTT ? computeZobristHash(state) : 0n;
  let ttBestMove: MoveAction | undefined;

  if (useTT) {
    const entry = ctx.tt.get(hash);
    if (entry) {
      ttBestMove = entry.bestMove;
      if (entry.depth >= depth) {
        ctx.ttHits++;
        if (entry.flag === 'EXACT') return { score: entry.score, bestMove: entry.bestMove };
        if (entry.flag === 'LOWER') alpha = Math.max(alpha, entry.score);
        else if (entry.flag === 'UPPER') beta = Math.min(beta, entry.score);
        if (alpha >= beta) return { score: entry.score, bestMove: entry.bestMove };
      }
    }
  }

  const candidates = generateCandidateMoves(state, maxWallsPerNode, personality);
  if (candidates.length === 0) {
    return { score: evaluateState(state, maximizingPlayerId, weights) };
  }

  if (useTT || ply > 0) {
    orderMoves(candidates, ttBestMove, ply, ctx);
  }

  const isMaximizing = state.currentPlayerIndex === maximizingPlayerId;
  let bestMove = candidates[0];
  let bestScore = isMaximizing ? -Infinity : Infinity;

  for (const move of candidates) {
    const nextState = applyMove(state, move, 0);
    const { score } = alphaBeta(
      nextState,
      depth - 1,
      ply + 1,
      alpha,
      beta,
      maximizingPlayerId,
      ctx,
      useTT,
      Math.max(4, maxWallsPerNode - 4),
      personality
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

    if (beta <= alpha) {
      ctx.recordKiller(ply, move);
      ctx.recordHistory(move, depth);
      break;
    }
  }

  if (useTT && !ctx.aborted) {
    let flag: 'EXACT' | 'LOWER' | 'UPPER' = 'EXACT';
    if (bestScore <= origAlpha) flag = 'UPPER';
    else if (bestScore >= origBeta) flag = 'LOWER';

    if (ctx.tt.size > 40_000) {
      ctx.tt.clear();
    }
    ctx.tt.set(hash, { depth, score: bestScore, flag, bestMove });
  }

  return { score: bestScore, bestMove };
}

/**
 * 4-Player MaxN search (each active player maximizes their own evaluation vector).
 * Exported for direct benchmarking against Paranoid Alpha-Beta in 4-player Arena.
 */
export function maxNSearch(
  state: GameState,
  depth: number,
  ctx: SearchContext,
  maxWallsPerNode = 6
): { scores: number[]; bestMove?: MoveAction } {
  ctx.nodes++;
  if (depth <= 0 || state.status === 'finished' || ctx.isTimedOut()) {
    return {
      scores: state.players.map((p) =>
        p.eliminated ? -9999 : evaluateState(state, p.id)
      ),
    };
  }

  const activeId = state.currentPlayerIndex;
  const candidates = generateCandidateMoves(state, maxWallsPerNode);
  if (candidates.length === 0) {
    return {
      scores: state.players.map((p) =>
        p.eliminated ? -9999 : evaluateState(state, p.id)
      ),
    };
  }

  let bestMove = candidates[0];
  let bestScores: number[] | null = null;

  for (const move of candidates) {
    const next = applyMove(state, move, 0);
    const { scores } = maxNSearch(next, depth - 1, ctx, Math.max(3, maxWallsPerNode - 3));
    if (ctx.aborted) break;
    if (!bestScores || scores[activeId] > bestScores[activeId]) {
      bestScores = scores;
      bestMove = move;
    }
  }

  return {
    scores: bestScores ?? state.players.map((p) => (p.eliminated ? -9999 : evaluateState(state, p.id))),
    bestMove,
  };
}

/**
 * 4-Player Paranoid Alpha-Beta search (treats all opponents as a coalition minimizing our score).
 * Supports full alpha-beta pruning & transposition tables for significantly deeper search.
 */
export function paranoidSearch(
  state: GameState,
  maxDepth: number,
  timeBudgetMs: number,
  personality: BotPersonality = 'balanced'
): { move?: MoveAction; score: number; depthReached: number; nodes: number } {
  const currentId = state.currentPlayerIndex;
  const ctx = new SearchContext();
  ctx.deadline = performance.now() + timeBudgetMs;
  let bestMove: MoveAction | undefined;
  let bestScore = 0;
  let depthReached = 1;

  for (let d = 1; d <= maxDepth; d++) {
    const res = alphaBeta(state, d, 0, -Infinity, Infinity, currentId, ctx, true, 8, personality);
    if (ctx.aborted) break;
    if (res.bestMove) {
      bestMove = res.bestMove;
      bestScore = res.score;
      depthReached = d;
    }
    if (Math.abs(bestScore) > 9000) break;
  }

  return { move: bestMove, score: bestScore, depthReached, nodes: ctx.nodes };
}

function chooseBeginnerMove(state: GameState): MoveAction {
  const legalPawns = getLegalPawnMoves(state);
  const currentPlayer = state.players[state.currentPlayerIndex];
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);

  const sorted = [...legalPawns].sort(
    (a, b) =>
      shortestPathDistance(a, currentPlayer.goalEdge, state.boardSize, horizontal, vertical) -
      shortestPathDistance(b, currentPlayer.goalEdge, state.boardSize, horizontal, vertical)
  );

  if (
    sorted.length > 0 &&
    shortestPathDistance(sorted[0], currentPlayer.goalEdge, state.boardSize, horizontal, vertical) === 0
  ) {
    return { type: 'pawn', to: sorted[0] };
  }

  if (sorted.length > 0 && (Math.random() < 0.84 || currentPlayer.wallsRemaining === 0)) {
    const pickIdx = Math.random() < 0.65 ? 0 : Math.floor(Math.random() * sorted.length);
    return { type: 'pawn', to: sorted[pickIdx] };
  }

  const candidates = generateCandidateMoves(state, 4);
  const walls = candidates.filter((m) => m.type === 'wall');
  if (walls.length > 0) {
    return walls[Math.floor(Math.random() * walls.length)];
  }
  return { type: 'pawn', to: sorted[0] };
}

function chooseCasualMove(
  state: GameState,
  personality: BotPersonality = 'balanced'
): { move: MoveAction; score: number } {
  const weights = getPersonalityWeights(personality);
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

  let oppDist = Infinity;
  for (const p of state.players) {
    if (p.id === currentId || p.eliminated) continue;
    const d = shortestPathDistance(p.position, p.goalEdge, state.boardSize, horizontal, vertical);
    if (d !== -1 && d < oppDist) oppDist = d;
  }

  const candidates = generateCandidateMoves(state, 8, personality);
  const bestPawn = candidates.find((m) => m.type === 'pawn')!;
  if (myDist <= 1) {
    return { move: bestPawn, score: evaluateState(applyMove(state, bestPawn, 0), currentId, weights) };
  }

  const shouldTryWall =
    personality === 'architect'
      ? oppDist <= myDist + 2
      : personality === 'sprinter'
        ? oppDist < myDist - 1
        : oppDist <= myDist;

  if (shouldTryWall && currentPlayer.wallsRemaining > 0) {
    const bestWall = candidates.find((m) => m.type === 'wall');
    if (bestWall) {
      const nextState = applyMove(state, bestWall, 0);
      const score = evaluateState(nextState, currentId, weights);
      const pawnScore = evaluateState(applyMove(state, bestPawn, 0), currentId, weights);
      const margin = personality === 'architect' ? 0 : personality === 'sprinter' ? 12 : 5;
      if (score > pawnScore + margin) {
        return { move: bestWall, score };
      }
    }
  }

  return { move: bestPawn, score: evaluateState(applyMove(state, bestPawn, 0), currentId, weights) };
}

/**
 * Computes a guaranteed-legal AI move for PathBot 2.0 across 5 distinct difficulty levels
 * in both 2-player and 4-player modes.
 */
export function computeAIMove(
  state: GameState,
  difficulty: AIDifficulty,
  requestId = 'sync',
  timeBudgetMs = 1100,
  personality: BotPersonality = 'balanced'
): AIResult {
  const start = performance.now();
  const currentId = state.currentPlayerIndex;
  const isFourPlayer = state.players.length === 4;
  const weights = getPersonalityWeights(personality);

  let chosenMove: MoveAction | undefined;
  let depthReached = 1;
  let nodesEvaluated = 1;
  let evaluation = 0;

  if (difficulty === 'beginner') {
    chosenMove = chooseBeginnerMove(state);
    evaluation = evaluateState(applyMove(state, chosenMove, 0), currentId, weights);
  } else if (difficulty === 'casual') {
    const res = chooseCasualMove(state, personality);
    chosenMove = res.move;
    evaluation = res.score;
  } else if (isFourPlayer) {
    // Benchmarked Paranoid Alpha-Beta with Zobrist TT for 4-player Arena
    const maxDepth = difficulty === 'intermediate' ? 2 : 3;
    const budget = difficulty === 'intermediate' ? Math.min(timeBudgetMs, 450) : Math.min(timeBudgetMs, 850);
    const res = paranoidSearch(state, maxDepth, budget, personality);
    chosenMove = res.move;
    evaluation = res.score;
    depthReached = res.depthReached;
    nodesEvaluated = res.nodes;
  } else if (difficulty === 'intermediate') {
    const ctx = new SearchContext();
    ctx.deadline = start + Math.min(timeBudgetMs, 450);
    const res = alphaBeta(state, 2, 0, -Infinity, Infinity, currentId, ctx, false, 10, personality);
    chosenMove = res.bestMove;
    evaluation = res.score;
    depthReached = 2;
    nodesEvaluated = ctx.nodes;
  } else if (difficulty === 'advanced') {
    // Level 4: Iterative Deepening + Zobrist TT + PV + Killer/History heuristics
    const ctx = new SearchContext();
    ctx.deadline = start + Math.min(timeBudgetMs, 750);
    const maxDepth = 4;
    for (let depth = 1; depth <= maxDepth; depth++) {
      const res = alphaBeta(state, depth, 0, -Infinity, Infinity, currentId, ctx, true, 12, personality);
      if (ctx.aborted) break;
      if (res.bestMove) {
        chosenMove = res.bestMove;
        evaluation = res.score;
        depthReached = depth;
      }
      if (Math.abs(evaluation) > 9000) break;
    }
    nodesEvaluated = ctx.nodes;
  } else {
    // Level 5 Expert: Iterative Deepening (up to depth 5) + Zobrist TT + PV + Killer/History + Dynamic budget
    const dynamicBudget = state.ply < 4 ? Math.min(timeBudgetMs, 650) : timeBudgetMs;
    const ctx = new SearchContext();
    ctx.deadline = start + dynamicBudget;
    const maxDepth = 5;

    for (let depth = 1; depth <= maxDepth; depth++) {
      const res = alphaBeta(state, depth, 0, -Infinity, Infinity, currentId, ctx, true, 16, personality);
      if (ctx.aborted) break;
      if (res.bestMove) {
        chosenMove = res.bestMove;
        evaluation = res.score;
        depthReached = depth;
      }
      if (Math.abs(evaluation) > 9000) break;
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
