import { describe, expect, it } from 'vitest';
import fourPlayerFixtures from '@shared/game-rule-fixtures/four_player_rules.json';
import {
  applyMove,
  createInitialState,
  getLegalPawnMoves,
  resignGame,
  timeoutPlayer,
  validateWallPlacement,
} from './index';
import type { BoardSize, GameState, GoalEdge, WallOrientation } from './types';

describe('PathClash Four-Player Arena Engine', () => {
  it('passes 100% of shared four-player JSON rule parity fixtures', () => {
    for (const tc of fourPlayerFixtures.cases) {
      const state: GameState = {
        boardSize: tc.boardSize as BoardSize,
        players: tc.players.map((p) => ({
          id: p.id,
          name: `P${p.id + 1}`,
          position: { row: p.row, col: p.col },
          goalEdge: p.goalEdge as GoalEdge,
          wallsRemaining: p.wallsRemaining,
          color: '#8B5CF6',
          eliminated: Boolean((p as { eliminated?: boolean }).eliminated),
        })),
        walls: (tc.walls ?? []).map((w) => ({
          row: w.row,
          col: w.col,
          orientation: w.orientation as WallOrientation,
        })),
        currentPlayerIndex: tc.currentPlayerIndex,
        status: 'playing',
        winnerId: null,
        winReason: null,
        moveHistory: [],
        ply: 0,
      };

      if ('expectedLegalPawnMoves' in tc && tc.expectedLegalPawnMoves) {
        const actual = getLegalPawnMoves(state)
          .map((m) => `${m.row},${m.col}`)
          .sort();
        const expected = tc.expectedLegalPawnMoves
          .map((m) => `${m.row},${m.col}`)
          .sort();
        expect(actual, `4P Fixture ${tc.id} moves`).toEqual(expected);
      }

      if ('wallTest' in tc && tc.wallTest) {
        const res = validateWallPlacement(state, {
          row: tc.wallTest.wall.row,
          col: tc.wallTest.wall.col,
          orientation: tc.wallTest.wall.orientation as WallOrientation,
        });
        expect(res.valid, `4P Fixture ${tc.id} wall`).toBe(tc.wallTest.expectedValid);
        if ('expectedCode' in tc.wallTest && tc.wallTest.expectedCode) {
          expect(res.code).toBe(tc.wallTest.expectedCode);
        }
      }
    }
  });

  it('rotates turns across 4 players and eliminates on resign/timeout until 1 remains', () => {
    let state = createInitialState({ playerCount: 4 });
    expect(state.players).toHaveLength(4);
    expect(state.players.every((p) => p.wallsRemaining === 5)).toBe(true);
    expect(state.players.map((p) => p.goalEdge)).toEqual(['TOP', 'BOTTOM', 'RIGHT', 'LEFT']);

    state = resignGame(state, 1);
    expect(state.status).toBe('playing');
    expect(state.players[1].eliminated).toBe(true);

    state = applyMove(state, { type: 'pawn', to: { row: 7, col: 4 } }, 1);
    expect(state.currentPlayerIndex).toBe(2);

    state = timeoutPlayer(state, 2);
    expect(state.status).toBe('playing');
    expect(state.currentPlayerIndex).toBe(3);

    state = resignGame(state, 3);
    expect(state.status).toBe('finished');
    expect(state.winnerId).toBe(0);
    expect(state.winReason).toBe('resignation');
  });
});
