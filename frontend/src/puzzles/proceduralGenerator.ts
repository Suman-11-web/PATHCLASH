import {
  applyMove,
  buildWallLookup,
  createInitialState,
  getLegalPawnMoves,
  shortestPathDistance,
  validateMove,
  validateWallPlacement,
} from '../game-engine';
import type { GameState, MoveAction, Wall } from '../game-engine/types';
import type { PuzzleDTO } from '../services/api';

export type ProceduralTheme = 'immediate_win' | 'defensive_wall' | 'forced_jump' | 'endgame_race';

export interface ProceduralPuzzle extends PuzzleDTO {
  solution: MoveAction;
  procedural: true;
}

function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

/**
 * Generates a strictly engine-validated tactical puzzle for the requested theme and seed.
 * Every position and solution is verified via `validateMove` and `shortestPathDistance`.
 */
export function generateProceduralPuzzle(
  theme: ProceduralTheme,
  seed: number = Date.now() & 0xffff
): ProceduralPuzzle {
  const rand = seededRandom(seed);
  const col = 2 + Math.floor(rand() * 5); // 2..6

  if (theme === 'immediate_win') {
    const state = createInitialState({ boardSize: 9, wallsPerPlayer: 4 });
    state.players[0].position = { row: 1, col };
    state.players[1].position = { row: 6, col: (col + 2) % 9 };
    const solution: MoveAction = { type: 'pawn', to: { row: 0, col } };
    if (!validateMove(state, solution).valid) {
      throw new Error('Generated immediate_win puzzle failed validation');
    }
    return {
      slug: `proc-win-${seed}`,
      title: `Goal Sprint Drill #${seed % 1000}`,
      description: 'You stand one step from the North goal edge. Find the immediate winning move.',
      difficulty: 'beginner',
      category: 'best_move',
      rating: 1050,
      initial_state: state,
      total_steps: 1,
      hint: 'Advance your pawn straight onto row 0 to win immediately.',
      explanation: 'Always convert an unblocked 1-step sprint to the goal edge without wasting walls.',
      is_daily: false,
      solved: false,
      attempts_count: 0,
      completed_at: null,
      solution,
      procedural: true,
    };
  }

  if (theme === 'forced_jump') {
    const state = createInitialState({ boardSize: 9, wallsPerPlayer: 3 });
    state.players[0].position = { row: 2, col };
    state.players[1].position = { row: 1, col };
    const solution: MoveAction = { type: 'pawn', to: { row: 0, col } };
    if (!validateMove(state, solution).valid) {
      throw new Error('Generated forced_jump puzzle failed validation');
    }
    return {
      slug: `proc-jump-${seed}`,
      title: `Straight Jump Finish #${seed % 1000}`,
      description: 'Your rival stands directly in front of you on row 1. Leap over them to reach the goal edge in one move.',
      difficulty: 'intermediate',
      category: 'best_move',
      rating: 1320,
      initial_state: state,
      total_steps: 1,
      hint: 'When face-to-face with no wall behind your opponent, you can jump straight over them.',
      explanation: 'A legal straight jump skips two rows in one turn, crossing the goal line immediately.',
      is_daily: false,
      solved: false,
      attempts_count: 0,
      completed_at: null,
      solution,
      procedural: true,
    };
  }

  if (theme === 'defensive_wall') {
    const state = createInitialState({ boardSize: 9, wallsPerPlayer: 4 });
    state.players[0].position = { row: 3, col: Math.min(7, col + 1) };
    state.players[1].position = { row: 7, col };
    const wallRow = 7;
    const wallCol = Math.min(7, col);
    const solution: MoveAction = {
      type: 'wall',
      wall: { row: wallRow, col: wallCol, orientation: 'H' },
    };
    const check = validateWallPlacement(state, solution.wall, 0);
    if (!check.valid) {
      throw new Error('Generated defensive_wall puzzle failed validation');
    }
    return {
      slug: `proc-wall-${seed}`,
      title: `Emergency Barricade #${seed % 1000}`,
      description: 'Your opponent is one step from winning on the South edge! Place a horizontal wall directly in front of them to buy crucial turns.',
      difficulty: 'casual',
      category: 'wall_tactics',
      rating: 1240,
      initial_state: state,
      total_steps: 1,
      hint: 'Switch to H-Wall and block the edge directly south of your opponent on row 7.',
      explanation: 'Blocking an opponent who is 1 step from their goal forces a detour while keeping your own path open.',
      is_daily: false,
      solved: false,
      attempts_count: 0,
      completed_at: null,
      solution,
      procedural: true,
    };
  }

  // endgame_race: Corridor with side wall forcing diagonal sidestep or optimal detour
  const state = createInitialState({ boardSize: 9, wallsPerPlayer: 2 });
  const c = 4;
  state.players[0].position = { row: 2, col: c };
  state.players[1].position = { row: 1, col: c };
  const walls: Wall[] = [{ row: 0, col: c, orientation: 'H', placedBy: 1 }];
  state.walls = walls;

  // With H-wall behind opponent at (0,4), P0 can sidestep diagonally to (1,3) or (1,5)
  const legal = getLegalPawnMoves(state, 0);
  const { horizontal, vertical } = buildWallLookup(state.walls, state.boardSize);
  const bestPos = [...legal].sort(
    (a, b) =>
      shortestPathDistance(a, 'TOP', state.boardSize, horizontal, vertical) -
      shortestPathDistance(b, 'TOP', state.boardSize, horizontal, vertical)
  )[0];

  const solution: MoveAction = { type: 'pawn', to: bestPos };
  return {
    slug: `proc-endgame-${seed}`,
    title: `Diagonal Sidestep Escape #${seed % 1000}`,
    description: 'A horizontal barricade behind your rival blocks a straight jump. Use a diagonal sidestep to slip past them toward the goal.',
    difficulty: 'advanced',
    category: 'best_move',
    rating: 1480,
    initial_state: state,
    total_steps: 1,
    hint: 'When a wall sits directly behind an adjacent opponent, you may step diagonally around them.',
    explanation: 'Diagonal sidesteps save a full tempo compared to backing away from a blocked face-off.',
    is_daily: false,
    solved: false,
    attempts_count: 0,
    completed_at: null,
    solution,
    procedural: true,
  };
}

/**
 * Evaluates a player's attempt against a procedural puzzle using the authoritative rules engine.
 */
export function verifyProceduralAttempt(
  puzzle: ProceduralPuzzle,
  state: GameState,
  action: MoveAction
): { correct: boolean; nextState?: GameState; message: string } {
  const check = validateMove(state, action);
  if (!check.valid) {
    return { correct: false, message: check.reason || 'Illegal move.' };
  }

  // Exact solution match OR equally winning / equally strong blocking move
  const next = applyMove(state, action);
  if (sameAction(action, puzzle.solution) || (next.status === 'finished' && next.winnerId === 0)) {
    return { correct: true, nextState: next, message: puzzle.explanation };
  }

  // For defensive_wall, accept any legal H-wall that extends opponent's shortest path by >= 1
  if (puzzle.slug.startsWith('proc-wall-') && action.type === 'wall') {
    const beforeLookup = buildWallLookup(state.walls, state.boardSize);
    const afterLookup = buildWallLookup(next.walls, next.boardSize);
    const beforeOpp = shortestPathDistance(
      state.players[1].position,
      state.players[1].goalEdge,
      state.boardSize,
      beforeLookup.horizontal,
      beforeLookup.vertical
    );
    const afterOpp = shortestPathDistance(
      next.players[1].position,
      next.players[1].goalEdge,
      next.boardSize,
      afterLookup.horizontal,
      afterLookup.vertical
    );
    if (afterOpp > beforeOpp) {
      return { correct: true, nextState: next, message: puzzle.explanation };
    }
  }

  return {
    correct: false,
    message: 'That legal move misses the strongest tactical continuation. Try again or use a hint!',
  };
}
