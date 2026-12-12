import { describe, expect, it } from 'vitest';
import fixtureData from '@shared/game-rule-fixtures/standard_rules.json';
import {
  agreeDraw,
  applyMove,
  createInitialState,
  findShortestPath,
  getAllShortestDistances,
  getLegalPawnMoves,
  getLegalWallPlacements,
  resignGame,
  timeoutPlayer,
  undoMoves,
  validateMove,
  validateWallPlacement,
} from './index';
import type { BoardSize, GameState, GoalEdge, MoveAction, WallOrientation } from './types';

describe('PathClash Core Game Engine', () => {
  it('initializes standard 9x9 two-player game properly', () => {
    const state = createInitialState();
    expect(state.boardSize).toBe(9);
    expect(state.players).toHaveLength(2);
    expect(state.players[0].position).toEqual({ row: 8, col: 4 });
    expect(state.players[0].goalEdge).toBe('TOP');
    expect(state.players[0].wallsRemaining).toBe(10);
    expect(state.players[1].position).toEqual({ row: 0, col: 4 });
    expect(state.players[1].goalEdge).toBe('BOTTOM');
    expect(state.players[1].wallsRemaining).toBe(10);
    expect(state.status).toBe('playing');
  });

  it('supports custom 7x7 and 11x11 boards with custom wall counts', () => {
    const small = createInitialState({ boardSize: 7, wallsPerPlayer: 6 });
    expect(small.players[0].position).toEqual({ row: 6, col: 3 });
    expect(small.players[1].position).toEqual({ row: 0, col: 3 });
    expect(small.players[0].wallsRemaining).toBe(6);

    const large = createInitialState({ boardSize: 11, wallsPerPlayer: 12 });
    expect(large.players[0].position).toEqual({ row: 10, col: 5 });
    expect(large.players[1].position).toEqual({ row: 0, col: 5 });
    expect(large.players[0].wallsRemaining).toBe(12);
  });

  it('passes 100% of shared JSON rule parity fixtures', () => {
    for (const testCase of fixtureData.cases) {
      const state: GameState = {
        boardSize: testCase.boardSize as BoardSize,
        players: testCase.players.map((p) => ({
          id: p.id,
          name: `Player ${p.id + 1}`,
          position: { ...p.position },
          goalEdge: p.goalEdge as GoalEdge,
          wallsRemaining: p.wallsRemaining,
          color: '#8B5CF6',
        })),
        walls: (testCase.walls ?? []).map((w) => ({
          row: w.row,
          col: w.col,
          orientation: w.orientation as WallOrientation,
        })),
        currentPlayerIndex: testCase.currentPlayerIndex,
        status: 'playing',
        winnerId: null,
        winReason: null,
        moveHistory: [],
        ply: 0,
      };

      if (testCase.expectedLegalPawnMoves) {
        const actual = getLegalPawnMoves(state)
          .map((m) => `${m.row},${m.col}`)
          .sort();
        const expected = testCase.expectedLegalPawnMoves
          .map((m) => `${m.row},${m.col}`)
          .sort();
        expect(actual, `Fixture ${testCase.id} legal pawn moves`).toEqual(expected);
      }

      if (testCase.expectedShortestDistances) {
        expect(getAllShortestDistances(state), `Fixture ${testCase.id} distances`).toEqual(
          testCase.expectedShortestDistances
        );
      }

      if (testCase.wallChecks) {
        for (const check of testCase.wallChecks) {
          const result = validateWallPlacement(state, {
            row: check.wall.row,
            col: check.wall.col,
            orientation: check.wall.orientation as WallOrientation,
          });
          expect(result.valid, `Fixture ${testCase.id} wall ${JSON.stringify(check.wall)}`).toBe(
            check.expectedValid
          );
          if (check.expectedCode) {
            expect(result.code).toBe(check.expectedCode);
          }
        }
      }

      if (testCase.applyAction) {
        const next = applyMove(state, testCase.applyAction as MoveAction, 1000);
        expect(next.status).toBe(testCase.expectedStatus);
        expect(next.winnerId).toBe(testCase.expectedWinnerId);
        expect(next.winReason).toBe(testCase.expectedWinReason);
      }
    }
  });

  it('enforces turns, decrements wall inventory, and restores state cleanly on undo', () => {
    let state = createInitialState();
    state = applyMove(state, { type: 'pawn', to: { row: 7, col: 4 } }, 1);
    expect(state.currentPlayerIndex).toBe(1);
    expect(state.moveHistory[0].notation).toBe('e2');

    state = applyMove(state, { type: 'wall', wall: { row: 6, col: 4, orientation: 'H' } }, 2);
    expect(state.currentPlayerIndex).toBe(0);
    expect(state.players[1].wallsRemaining).toBe(9);
    expect(state.walls).toHaveLength(1);
    expect(state.moveHistory[1].notation).toBe('e2h');

    // Player 0 cannot move through the horizontal wall at (6,4)
    expect(validateMove(state, { type: 'pawn', to: { row: 6, col: 4 } }).valid).toBe(false);

    // Undo both moves
    const undone = undoMoves(state, 2);
    expect(undone.ply).toBe(0);
    expect(undone.currentPlayerIndex).toBe(0);
    expect(undone.walls).toHaveLength(0);
    expect(undone.players[0].position).toEqual({ row: 8, col: 4 });
    expect(undone.players[1].wallsRemaining).toBe(10);
  });

  it('enumerates all 128 legal wall placements on an empty 9x9 board', () => {
    const state = createInitialState();
    const legalWalls = getLegalWallPlacements(state);
    expect(legalWalls).toHaveLength(128);
  });

  it('computes accurate BFS shortest paths around barricades', () => {
    let state = createInitialState();
    state = applyMove(state, { type: 'wall', wall: { row: 7, col: 4, orientation: 'H' } }, 1);
    const path = findShortestPath(state.players[0].position, 'TOP', state.boardSize, state.walls);
    expect(path.reachable).toBe(true);
    expect(path.distance).toBe(9); // Must detour 1 step left around the wall
  });

  it('handles resignation, draw agreement, and timeout', () => {
    const state = createInitialState();
    const resigned = resignGame(state, 0);
    expect(resigned.status).toBe('finished');
    expect(resigned.winnerId).toBe(1);
    expect(resigned.winReason).toBe('resignation');

    const drawn = agreeDraw(state);
    expect(drawn.status).toBe('finished');
    expect(drawn.winnerId).toBeNull();
    expect(drawn.winReason).toBe('draw_agreement');

    const timedOut = timeoutPlayer(state, 1);
    expect(timedOut.status).toBe('finished');
    expect(timedOut.winnerId).toBe(0);
    expect(timedOut.winReason).toBe('timeout');
  });
});
