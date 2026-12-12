import { describe, expect, it } from 'vitest';
import { applyMove, createInitialState, eliminatePlayer, validateMove } from '../game-engine';
import { computeAIMove } from './engine';

describe('AI Engine — measurable strength, wall conservation & 4-player correctness', () => {
  it('Advanced AI outperforms Beginner AI in head-to-head 7x7 matches within time budget', () => {
    let advancedWins = 0;
    const totalGames = 4;

    for (let g = 0; g < totalGames; g++) {
      let state = createInitialState({ boardSize: 7, wallsPerPlayer: 6 });
      const advancedSeat = g % 2; // Alternate who goes first

      let plies = 0;
      while (state.status === 'playing' && plies < 90) {
        const diff = state.currentPlayerIndex === advancedSeat ? 'advanced' : 'beginner';
        const res = computeAIMove(state, diff, `bench-${g}-${plies}`, 350);
        expect(validateMove(state, res.move).valid).toBe(true);
        expect(res.elapsedMs).toBeLessThan(650);
        state = applyMove(state, res.move, plies);
        plies++;
      }

      if (state.winnerId === advancedSeat) {
        advancedWins++;
      }
    }

    // Advanced must win at least 3 of 4 games against Beginner
    expect(advancedWins).toBeGreaterThanOrEqual(3);
  });

  it('conserves walls and takes immediate winning pawn step in endgame', () => {
    let state = createInitialState({ boardSize: 9, wallsPerPlayer: 10 });
    // Place Player 0 one step from TOP goal (row 1, col 4)
    state = {
      ...state,
      players: [
        { ...state.players[0], position: { row: 1, col: 4 } },
        { ...state.players[1], position: { row: 7, col: 4 } },
      ],
      currentPlayerIndex: 0,
    };

    for (const diff of ['beginner', 'casual', 'intermediate', 'advanced', 'expert'] as const) {
      const res = computeAIMove(state, diff, `endgame-${diff}`, 300);
      expect(res.move.type).toBe('pawn');
      if (res.move.type === 'pawn') {
        expect(res.move.to.row).toBe(0);
      }
    }
  });

  it('computes legal moves in 4-player mode and ignores eliminated players', () => {
    let state = createInitialState({ playerCount: 4, boardSize: 9, wallsPerPlayer: 5 });
    state = eliminatePlayer(state, 1, 'resignation');

    for (let step = 0; step < 6; step++) {
      const res = computeAIMove(state, 'intermediate', `4p-${step}`, 300);
      expect(validateMove(state, res.move).valid).toBe(true);
      state = applyMove(state, res.move, step);
      expect(state.currentPlayerIndex).not.toBe(1);
    }
  });
});
