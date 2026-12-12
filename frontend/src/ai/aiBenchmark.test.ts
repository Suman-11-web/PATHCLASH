import { describe, expect, it } from 'vitest';
import { applyMove, createInitialState, eliminatePlayer, validateMove } from '../game-engine';
import { computeAIMove, maxNSearch, paranoidSearch } from './engine';

describe('PathBot AI 2.0 — strength, Zobrist TT speed, wall conservation & 4-player benchmarks', () => {
  it('Advanced AI outperforms Beginner AI in head-to-head 7x7 matches within time budget', () => {
    let advancedWins = 0;
    const totalGames = 4;

    for (let g = 0; g < totalGames; g++) {
      let state = createInitialState({ boardSize: 7, wallsPerPlayer: 6 });
      const advancedSeat = g % 2;

      let plies = 0;
      while (state.status === 'playing' && plies < 90) {
        const diff = state.currentPlayerIndex === advancedSeat ? 'advanced' : 'beginner';
        const res = computeAIMove(state, diff, `bench-${g}-${plies}`, 350);
        expect(validateMove(state, res.move).valid).toBe(true);
        expect(res.elapsedMs).toBeLessThan(700);
        state = applyMove(state, res.move, plies);
        plies++;
      }

      if (state.winnerId === advancedSeat) {
        advancedWins++;
      }
    }

    expect(advancedWins).toBeGreaterThanOrEqual(3);
  });

  it('conserves walls and takes immediate winning pawn step in endgame across all 5 levels', () => {
    let state = createInitialState({ boardSize: 9, wallsPerPlayer: 10 });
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

  it('reaches deeper search depths with Zobrist TT on Expert than Intermediate', () => {
    let state = createInitialState({ boardSize: 9, wallsPerPlayer: 10 });
    state = applyMove(state, { type: 'pawn', to: { row: 7, col: 4 } }, 1);
    state = applyMove(state, { type: 'pawn', to: { row: 1, col: 4 } }, 2);

    const inter = computeAIMove(state, 'intermediate', 'cmp-inter', 400);
    const expert = computeAIMove(state, 'expert', 'cmp-expert', 600);

    expect(validateMove(state, inter.move).valid).toBe(true);
    expect(validateMove(state, expert.move).valid).toBe(true);
    expect(expert.depthReached).toBeGreaterThanOrEqual(inter.depthReached);
  });

  it('benchmarks 4-player Paranoid Alpha-Beta vs MaxN and ignores eliminated players', () => {
    let state = createInitialState({ playerCount: 4, boardSize: 9, wallsPerPlayer: 5 });
    state = eliminatePlayer(state, 1, 'resignation');

    const pRes = paranoidSearch(state, 3, 250);
    expect(pRes.move).toBeDefined();
    expect(validateMove(state, pRes.move!).valid).toBe(true);

    const maxNCtx = {
      nodes: 0,
      ttHits: 0,
      deadline: performance.now() + 250,
      aborted: false,
      tt: new Map(),
      killers: [],
      history: new Map(),
      isTimedOut() {
        if ((this.nodes & 63) === 0 && performance.now() >= this.deadline) this.aborted = true;
        return this.aborted;
      },
      recordKiller() {},
      recordHistory() {},
    };
    const mRes = maxNSearch(state, 2, maxNCtx as any, 5);
    expect(mRes.bestMove).toBeDefined();
    expect(validateMove(state, mRes.bestMove!).valid).toBe(true);

    for (let step = 0; step < 6; step++) {
      const res = computeAIMove(state, 'intermediate', `4p-${step}`, 300);
      expect(validateMove(state, res.move).valid).toBe(true);
      state = applyMove(state, res.move, step);
      expect(state.currentPlayerIndex).not.toBe(1);
    }
  });
});
