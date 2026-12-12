import { describe, expect, it } from 'vitest';
import {
  applyMove,
  buildWallLookup,
  computeZobristHash,
  createInitialState,
  getLegalPawnMoves,
  shortestPathDistance,
  undoMoves,
  validateMove,
  validateWallPlacement,
} from './index';
import type { BoardSize, MoveAction } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Core Game Engine 2.0 — Property-Based & Randomized Invariants', () => {
  it('Zobrist hashing is deterministic and invariant to wall insertion order', () => {
    let s1 = createInitialState({ boardSize: 9, wallsPerPlayer: 10 });
    let s2 = createInitialState({ boardSize: 9, wallsPerPlayer: 10 });

    const wA: MoveAction = { type: 'wall', wall: { row: 2, col: 3, orientation: 'H' } };
    const wB: MoveAction = { type: 'wall', wall: { row: 5, col: 5, orientation: 'V' } };

    s1 = applyMove(applyMove(s1, wA, 1), wB, 2);
    s2 = applyMove(applyMove(s2, wB, 1), wA, 2);

    expect(computeZobristHash(s1)).toBe(computeZobristHash(s2));
  });

  it('maintains path reachability, wall counts, and exact undo invariants across randomized 2P and 4P playouts', () => {
    const configs: Array<{ playerCount: 2 | 4; boardSize: BoardSize; walls: number; seed: number }> = [
      { playerCount: 2, boardSize: 7, walls: 6, seed: 101 },
      { playerCount: 2, boardSize: 9, walls: 10, seed: 202 },
      { playerCount: 2, boardSize: 11, walls: 10, seed: 303 },
      { playerCount: 4, boardSize: 9, walls: 5, seed: 404 },
    ];

    for (const cfg of configs) {
      const rand = mulberry32(cfg.seed);
      let state = createInitialState({
        playerCount: cfg.playerCount,
        boardSize: cfg.boardSize,
        wallsPerPlayer: cfg.walls,
      });

      const initialWallTotal = cfg.playerCount * cfg.walls;

      for (let ply = 0; ply < 40 && state.status === 'playing'; ply++) {
        const beforeHash = computeZobristHash(state);
        const mover = state.players[state.currentPlayerIndex];
        const legalPawns = getLegalPawnMoves(state);
        expect(legalPawns.length).toBeGreaterThan(0);

        let action: MoveAction = {
          type: 'pawn',
          to: legalPawns[Math.floor(rand() * legalPawns.length)],
        };

        // 40% chance to attempt a random legal wall placement
        if (mover.wallsRemaining > 0 && rand() < 0.4) {
          const dim = cfg.boardSize - 1;
          for (let tries = 0; tries < 12; tries++) {
            const wall = {
              row: Math.floor(rand() * dim),
              col: Math.floor(rand() * dim),
              orientation: (rand() < 0.5 ? 'H' : 'V') as 'H' | 'V',
            };
            if (validateWallPlacement(state, wall).valid) {
              action = { type: 'wall', wall };
              break;
            }
          }
        }

        expect(validateMove(state, action).valid).toBe(true);
        const next = applyMove(state, action, ply + 1);

        // Invariant 1: Total walls (placed + remaining) is conserved
        const remSum = next.players.reduce((acc, p) => acc + p.wallsRemaining, 0);
        expect(remSum + next.walls.length).toBe(initialWallTotal);

        // Invariant 2: Every active player retains a valid BFS path to their goal edge
        const { horizontal, vertical } = buildWallLookup(next.walls, next.boardSize);
        for (const p of next.players) {
          if (p.eliminated) continue;
          const d = shortestPathDistance(p.position, p.goalEdge, next.boardSize, horizontal, vertical);
          expect(d).toBeGreaterThanOrEqual(0);
        }

        // Invariant 3: Undo restores exact previous Zobrist hash & pawn positions
        const restored = undoMoves(next, 1);
        expect(computeZobristHash(restored)).toBe(beforeHash);

        state = next;
      }
    }
  });
});
