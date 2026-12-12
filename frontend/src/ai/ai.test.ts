import { describe, expect, it } from 'vitest';
import { applyMove, createInitialState, validateMove } from '../game-engine';
import { AI_DIFFICULTIES, computeAIMove } from './index';

describe('PathClash 5-Level AI Engine', () => {
  it('returns strictly legal moves across all 5 difficulty levels', () => {
    const state = createInitialState();

    for (const diff of AI_DIFFICULTIES) {
      const result = computeAIMove(state, diff.id, `test-${diff.id}`, 350);
      expect(validateMove(state, result.move).valid, `AI level ${diff.id} legality`).toBe(true);
      expect(result.nodesEvaluated).toBeGreaterThanOrEqual(1);
    }
  });

  it('expert AI finds immediate 1-move win', () => {
    let state = createInitialState();
    state = {
      ...state,
      players: [
        { ...state.players[0], position: { row: 1, col: 4 } },
        { ...state.players[1], position: { row: 7, col: 4 } },
      ],
      currentPlayerIndex: 0,
    };

    const result = computeAIMove(state, 'expert', 'win-check', 400);
    expect(result.move).toEqual({ type: 'pawn', to: { row: 0, col: 4 } });
    const after = applyMove(state, result.move, 100);
    expect(after.status).toBe('finished');
    expect(after.winnerId).toBe(0);
  });

  it('plays multi-turn AI vs AI skirmish cleanly without illegal states', () => {
    let state = createInitialState({ boardSize: 7, wallsPerPlayer: 4 });
    for (let turn = 0; turn < 8 && state.status === 'playing'; turn++) {
      const diff = turn % 2 === 0 ? 'casual' : 'intermediate';
      const result = computeAIMove(state, diff, `skirmish-${turn}`, 250);
      expect(validateMove(state, result.move).valid).toBe(true);
      state = applyMove(state, result.move, turn);
    }
    expect(state.ply).toBeGreaterThan(0);
  });
});
