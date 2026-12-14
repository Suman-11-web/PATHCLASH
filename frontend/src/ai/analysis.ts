import {
  applyMove,
  buildWallLookup,
  shortestPathDistance,
} from '../game-engine';
import type { GameState, MoveAction, MoveRecord } from '../game-engine/types';
import { evaluateState, generateCandidateMoves } from './evaluate';

function formatMoveNotation(action: MoveAction, boardSize: number): string {
  if (action.type === 'pawn') {
    return `${String.fromCharCode(97 + action.to.col)}${boardSize - action.to.row}`;
  }
  return `${String.fromCharCode(97 + action.wall.col)}${boardSize - 1 - action.wall.row}${action.wall.orientation.toLowerCase()}`;
}

export type MoveQuality = 'brilliant' | 'great' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface AlternativeMoveSuggestion {
  action: MoveAction;
  notation: string;
  evalForMover: number;
  advantageOverPlayed: number;
}

export interface PlyAnalysis {
  ply: number;
  playerId: number;
  notation: string;
  action: MoveAction;
  stateAfter: GameState;
  p0Distance: number;
  p1Distance: number;
  evalP0: number;
  evalLoss: number;
  quality: MoveQuality;
  isTurningPoint: boolean;
  alternatives: AlternativeMoveSuggestion[];
  explanation: string;
}

export interface MatchAnalysisReport {
  states: GameState[];
  plies: PlyAnalysis[];
  playerAccuracy: [number, number];
  turningPoints: PlyAnalysis[];
  summary: {
    totalPlies: number;
    wallsPlaced: [number, number];
    blunders: [number, number];
    mistakes: [number, number];
    inaccuracies: [number, number];
    bestMoves: [number, number];
    brilliantMoves: [number, number];
  };
}

function classifyMoveQuality(
  evalLoss: number,
  action: MoveAction,
  distBefore: [number, number],
  distAfter: [number, number],
  playerId: number,
  gapOverSecondBest: number
): MoveQuality {
  const oppId = playerId === 0 ? 1 : 0;
  const myDelta = distAfter[playerId] - distBefore[playerId];
  const oppDelta = distAfter[oppId] - distBefore[oppId];
  if (
    evalLoss <= 1.5 &&
    ((action.type === 'wall' && oppDelta >= 2 && myDelta <= 0) || gapOverSecondBest >= 12)
  ) {
    return 'brilliant';
  }
  if (evalLoss <= 2.5) return 'great';
  if (evalLoss <= 8) return 'good';
  if (evalLoss <= 16) return 'inaccuracy';
  if (evalLoss <= 28) return 'mistake';
  return 'blunder';
}

function sameAction(a: MoveAction, b: MoveAction): boolean {
  if (a.type !== b.type) return false;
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

function getDistances(state: GameState): [number, number] {
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const d0 = shortestPathDistance(
    state.players[0].position,
    state.players[0].goalEdge,
    state.boardSize,
    horizontal,
    vertical
  );
  const d1 = shortestPathDistance(
    state.players[1].position,
    state.players[1].goalEdge,
    state.boardSize,
    horizontal,
    vertical
  );
  return [d0, d1];
}

function buildExplanation(
  action: MoveAction,
  quality: MoveQuality,
  distBefore: [number, number],
  distAfter: [number, number],
  playerId: number,
  bestAlt: AlternativeMoveSuggestion | undefined,
  notation: string
): string {
  const oppId = playerId === 0 ? 1 : 0;
  const myDelta = distAfter[playerId] - distBefore[playerId];
  const oppDelta = distAfter[oppId] - distBefore[oppId];

  if (action.type === 'wall') {
    if (oppDelta >= 2 && myDelta <= 0) {
      return `Strong wall at ${notation}: adds +${oppDelta} steps to your opponent's shortest path without slowing your own route.`;
    }
    if (oppDelta <= 0) {
      return `Inefficient wall at ${notation}: did not lengthen your opponent's shortest path (${bestAlt ? `consider ${bestAlt.notation} instead` : 'keep advancing your pawn'}).`;
    }
    if (myDelta > oppDelta) {
      return `Self-blocking wall at ${notation}: slowed your own path by +${myDelta} steps while only costing your opponent +${oppDelta}.`;
    }
    return `Tactical wall at ${notation} shifted the opponent's path by +${oppDelta} step${oppDelta === 1 ? '' : 's'}.`;
  }

  if (quality === 'brilliant' || quality === 'great' || quality === 'good') {
    if (myDelta < 0) {
      return `Clean tempo advance to ${notation}, reducing your shortest path to ${distAfter[playerId]} step${distAfter[playerId] === 1 ? '' : 's'}.`;
    }
    return `Solid positioning at ${notation}, maintaining a ${distAfter[playerId]}-step route to the goal edge.`;
  }

  if (bestAlt && bestAlt.action.type === 'wall') {
    return `${notation} missed a stronger tactical wall (${bestAlt.notation}) that would have shifted the path race significantly.`;
  }
  if (bestAlt) {
    return `${notation} gave up tempo; ${bestAlt.notation} kept a tighter shortest-path advantage.`;
  }
  return `Pawn move to ${notation} left your shortest path at ${distAfter[playerId]} steps.`;
}

/**
 * Deterministically replays a completed match and evaluates every move using the
 * existing PathClash BFS shortest-path and tactical heuristic engine.
 */
export function analyzeMatchReplay(
  initialState: GameState,
  moves: MoveRecord[]
): MatchAnalysisReport {
  const states: GameState[] = [initialState];
  const plies: PlyAnalysis[] = [];

  const wallsPlaced: [number, number] = [0, 0];
  const blunders: [number, number] = [0, 0];
  const mistakes: [number, number] = [0, 0];
  const inaccuracies: [number, number] = [0, 0];
  const bestMoves: [number, number] = [0, 0];
  const brilliantMoves: [number, number] = [0, 0];
  const accuracyAccum: [number[], number[]] = [[], []];

  let current = initialState;
  let prevEvalP0 = evaluateState(initialState, 0);

  for (const record of moves) {
    const moverId = current.currentPlayerIndex;
    const distBefore = getDistances(current);
    const notation = record.notation || formatMoveNotation(record.action, current.boardSize);

    // Evaluate candidate legal alternatives from current position
    const candidates = generateCandidateMoves(current, 10);
    const scoredCandidates = candidates.map((cand) => {
      const nextCand = applyMove(current, cand, 0);
      return {
        action: cand,
        notation: formatMoveNotation(cand, current.boardSize),
        evalForMover: evaluateState(nextCand, moverId),
      };
    });
    scoredCandidates.sort((a, b) => b.evalForMover - a.evalForMover);

    const nextState = applyMove(current, record.action, record.timestamp || 0);
    const distAfter = getDistances(nextState);
    const evalForMover = evaluateState(nextState, moverId);
    const evalP0 = moverId === 0 ? evalForMover : -evalForMover;

    const bestScore = scoredCandidates.length > 0 ? Math.max(scoredCandidates[0].evalForMover, evalForMover) : evalForMover;
    const evalLoss = Math.max(0, Math.round((bestScore - evalForMover) * 10) / 10);
    const secondBest = scoredCandidates.find((c) => !sameAction(c.action, record.action));
    const gapOverSecondBest = secondBest ? evalForMover - secondBest.evalForMover : 0;
    const quality = classifyMoveQuality(
      evalLoss,
      record.action,
      distBefore,
      distAfter,
      moverId,
      gapOverSecondBest
    );

    const alternatives: AlternativeMoveSuggestion[] = scoredCandidates
      .filter((c) => !sameAction(c.action, record.action))
      .slice(0, 3)
      .map((c) => ({
        action: c.action,
        notation: c.notation,
        evalForMover: Math.round(c.evalForMover * 10) / 10,
        advantageOverPlayed: Math.round((c.evalForMover - evalForMover) * 10) / 10,
      }));

    const evalSwing = Math.abs(evalP0 - prevEvalP0);
    const leadFlipped = (prevEvalP0 > 4 && evalP0 < -4) || (prevEvalP0 < -4 && evalP0 > 4);
    const isTurningPoint = evalSwing >= 18 || leadFlipped || quality === 'blunder';

    const explanation = buildExplanation(
      record.action,
      quality,
      distBefore,
      distAfter,
      moverId,
      alternatives[0],
      notation
    );

    if (record.action.type === 'wall') wallsPlaced[moverId]++;
    if (quality === 'brilliant') {
      brilliantMoves[moverId]++;
      bestMoves[moverId]++;
    }
    if (quality === 'great') bestMoves[moverId]++;
    if (quality === 'inaccuracy') inaccuracies[moverId]++;
    if (quality === 'mistake') mistakes[moverId]++;
    if (quality === 'blunder') blunders[moverId]++;

    const moveAccuracy = Math.max(15, Math.min(100, Math.round(100 - evalLoss * 2.2)));
    accuracyAccum[moverId].push(moveAccuracy);

    plies.push({
      ply: record.ply,
      playerId: moverId,
      notation,
      action: record.action,
      stateAfter: nextState,
      p0Distance: distAfter[0],
      p1Distance: distAfter[1],
      evalP0: Math.round(evalP0 * 10) / 10,
      evalLoss,
      quality,
      isTurningPoint,
      alternatives,
      explanation,
    });

    states.push(nextState);
    current = nextState;
    prevEvalP0 = evalP0;
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? 100 : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  return {
    states,
    plies,
    playerAccuracy: [avg(accuracyAccum[0]), avg(accuracyAccum[1])],
    turningPoints: plies.filter((p) => p.isTurningPoint),
    summary: {
      totalPlies: plies.length,
      wallsPlaced,
      blunders,
      mistakes,
      inaccuracies,
      bestMoves,
      brilliantMoves,
    },
  };
}
