import type { GameState } from './types';

/**
 * Deterministic 64-bit Zobrist hashing for PathClash board positions.
 * Supports up to 4 players, board sizes up to 11x11, and up to 20 walls per player.
 * Order-independent over `state.walls` (XOR is commutative & associative).
 */
const MAX_BOARD = 11;
const MAX_PLAYERS = 4;
const MAX_WALL_INV = 21;

function splitMix64(seed: bigint): () => bigint {
  let state = seed;
  const MASK64 = (1n << 64n) - 1n;
  return () => {
    state = (state + 0x9e3779b97f4a7c15n) & MASK64;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
    return (z ^ (z >> 31n)) & MASK64;
  };
}

const nextRand = splitMix64(0x50415448434c4153n); // "PATHCLAS"

// Pawn position hashes: [playerId][row * MAX_BOARD + col]
const PAWN_KEYS: bigint[][] = Array.from({ length: MAX_PLAYERS }, () =>
  Array.from({ length: MAX_BOARD * MAX_BOARD }, () => nextRand())
);

// Eliminated flag hashes: [playerId]
const ELIM_KEYS: bigint[] = Array.from({ length: MAX_PLAYERS }, () => nextRand());

// Remaining wall inventory hashes: [playerId][wallsRemaining]
const WALL_COUNT_KEYS: bigint[][] = Array.from({ length: MAX_PLAYERS }, () =>
  Array.from({ length: MAX_WALL_INV }, () => nextRand())
);

// Placed wall hashes: [orientationIdx (0=H, 1=V)][row * MAX_BOARD + col]
const WALL_KEYS: bigint[][] = Array.from({ length: 2 }, () =>
  Array.from({ length: MAX_BOARD * MAX_BOARD }, () => nextRand())
);

// Side-to-move hashes: [currentPlayerIndex]
const TURN_KEYS: bigint[] = Array.from({ length: MAX_PLAYERS }, () => nextRand());

// Board size salt
const SIZE_KEYS: Record<number, bigint> = {
  7: nextRand(),
  9: nextRand(),
  11: nextRand(),
};

/**
 * Computes a deterministic 64-bit Zobrist hash for a PathClash GameState.
 */
export function computeZobristHash(state: GameState): bigint {
  let h = SIZE_KEYS[state.boardSize] ?? 0n;
  h ^= TURN_KEYS[state.currentPlayerIndex & 3];

  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.eliminated) {
      h ^= ELIM_KEYS[i];
    } else {
      h ^= PAWN_KEYS[i][p.position.row * MAX_BOARD + p.position.col];
    }
    const wCount = Math.max(0, Math.min(MAX_WALL_INV - 1, p.wallsRemaining));
    h ^= WALL_COUNT_KEYS[i][wCount];
  }

  for (let i = 0; i < state.walls.length; i++) {
    const w = state.walls[i];
    const ori = w.orientation === 'H' ? 0 : 1;
    h ^= WALL_KEYS[ori][w.row * MAX_BOARD + w.col];
  }

  return h;
}
