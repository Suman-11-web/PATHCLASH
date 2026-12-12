import { describe, expect, it } from 'vitest';
import { createInitialState } from '../game-engine';
import type { MoveRecord } from '../game-engine/types';
import { analyzeMatchReplay } from './analysis';

describe('Post-match AI Analysis Engine', () => {
  it('deterministically replays moves, calculates shortest paths, and identifies inefficient moves', () => {
    const initial = createInitialState({
      boardSize: 9,
      playerCount: 2,
      wallsPerPlayer: 10,
    });

    const moves: MoveRecord[] = [
      { ply: 1, playerId: 0, action: { type: 'pawn', to: { row: 7, col: 4 } }, notation: 'e2', timestamp: 1000 },
      { ply: 2, playerId: 1, action: { type: 'pawn', to: { row: 1, col: 4 } }, notation: 'e8', timestamp: 2000 },
      // Deliberately inefficient move: P0 steps backward to e1 instead of advancing
      { ply: 3, playerId: 0, action: { type: 'pawn', to: { row: 8, col: 4 } }, notation: 'e1', timestamp: 3000 },
      { ply: 4, playerId: 1, action: { type: 'wall', wall: { row: 6, col: 4, orientation: 'H' } }, notation: 'e2h', timestamp: 4000 },
    ];

    const report = analyzeMatchReplay(initial, moves);

    expect(report.states).toHaveLength(5);
    expect(report.plies).toHaveLength(4);
    expect(report.plies[0].p0Distance).toBe(7);
    expect(report.plies[1].p1Distance).toBe(7);

    // Moving backwards at ply 3 should be flagged as mistake/blunder with stronger alternatives
    const backwardPly = report.plies[2];
    expect(['mistake', 'blunder']).toContain(backwardPly.quality);
    expect(backwardPly.alternatives.length).toBeGreaterThan(0);
    expect(backwardPly.explanation.length).toBeGreaterThan(10);

    // Wall count summary
    expect(report.summary.wallsPlaced).toEqual([0, 1]);
  });
});
