import type { GameState } from './types';

export interface OpeningInfo {
  id: string;
  name: string;
  badge: string;
  description: string;
}

/**
 * Deterministic PathClash tactical opening & formation classifier.
 * Inspects the opening plies (2..16) and wall geometry to identify iconic lines.
 */
export function detectOpening(state: GameState): OpeningInfo | null {
  const history = state.moveHistory;
  if (!history || history.length < 2) return null;

  const N = state.boardSize;
  const mid = Math.floor(N / 2);

  if (state.players.length === 4) {
    const earlyWalls = history.slice(0, 8).filter((m) => m.action.type === 'wall').length;
    if (earlyWalls >= 2) {
      return {
        id: 'four-way-fortress',
        name: 'Four-Way Barricade',
        badge: '4P',
        description: 'Early multi-player wall crossfire in the central arena.',
      };
    }
    return {
      id: 'four-way-skirmish',
      name: 'Crossroads Rush',
      badge: '4P',
      description: 'All four pawns sprint toward the center intersection.',
    };
  }

  const first4 = history.slice(0, 4);
  const first8 = history.slice(0, 8);
  const wallsFirst4 = first4.filter((m) => m.action.type === 'wall');
  const wallsFirst8 = first8.filter((m) => m.action.type === 'wall');
  const hWalls = state.walls.filter((w) => w.orientation === 'H');
  const vWalls = state.walls.filter((w) => w.orientation === 'V');

  const p1 = state.players[0];
  const p2 = state.players[1];

  // Check for early barricade gambit (wall placed in first 2 plies)
  if (history.slice(0, 2).some((m) => m.action.type === 'wall')) {
    const firstWallMove = history.slice(0, 2).find((m) => m.action.type === 'wall');
    if (firstWallMove && firstWallMove.action.type === 'wall') {
      if (firstWallMove.action.wall.orientation === 'V') {
        return {
          id: 'early-sidewall-gambit',
          name: 'Sidewall Gambit',
          badge: 'Aggro',
          description: 'Immediate vertical flank wall to steer the race lane early.',
        };
      }
      return {
        id: 'early-barricade-gambit',
        name: 'Early Barricade Gambit',
        badge: 'Tactical',
        description: 'Immediate horizontal block on turn 1 to seize tempo.',
      };
    }
  }

  // Twin Gate Defense: two horizontal walls placed in first 8 plies
  if (wallsFirst8.length >= 2 && hWalls.length >= 2 && vWalls.length === 0) {
    return {
      id: 'twin-gate',
      name: 'Twin Gate Defense',
      badge: 'Control',
      description: 'Paired horizontal gates forcing wide lateral detours.',
    };
  }

  // Cross-Wall Fortress: both H and V walls interwoven in first 8 plies
  if (wallsFirst8.length >= 2 && hWalls.length >= 1 && vWalls.length >= 1) {
    return {
      id: 'shiller-barricade',
      name: 'Shiller Labyrinth',
      badge: 'Trap',
      description: 'Interlocking horizontal and vertical walls forming a tactical maze.',
    };
  }

  // Corridor Lock: two vertical walls creating a central chute
  if (vWalls.length >= 2) {
    return {
      id: 'corridor-lock',
      name: 'Mirror Corridor',
      badge: 'Positional',
      description: 'Vertical walls channeling both pawns into a high-speed lane.',
    };
  }

  // Diagonal Sidestep Opening: a pawn steps off center file in first 4 plies
  const offCenterEarly = first4.some(
    (m) => m.action.type === 'pawn' && Math.abs(m.action.to.col - mid) >= 1
  );
  if (offCenterEarly && wallsFirst4.length === 0) {
    return {
      id: 'flank-sidestep',
      name: 'Flank Sidestep',
      badge: 'Flexible',
      description: 'Early off-center maneuver to dodge standard central blocks.',
    };
  }

  // Center Sprint / Mirror Rush: pure central pawn advance with zero walls in first 4+ plies
  const allCenterPawns = first4.every(
    (m) => m.action.type === 'pawn' && m.action.to.col === mid
  );
  if (allCenterPawns && first4.length >= 4) {
    if (p1 && p2 && Math.abs(p1.position.row - p2.position.row) <= 2) {
      return {
        id: 'center-clash',
        name: 'Center Clash',
        badge: 'Sharp',
        description: 'Both pawns collide head-on down the center file for jump tempo.',
      };
    }
    return {
      id: 'center-sprint',
      name: 'Center Sprint',
      badge: 'Classic',
      description: 'Pure central opening — saving all 10 walls for the middlegame.',
    };
  }

  // Single tactical wall after initial pawn moves
  if (wallsFirst8.length === 1) {
    return {
      id: 'tempo-probe',
      name: 'Tempo Probe',
      badge: 'Balanced',
      description: 'Probing first wall to test opponent rerouting before committing.',
    };
  }

  return {
    id: 'standard-clash',
    name: 'Standard Opening',
    badge: 'Open',
    description: 'Balanced central development with full wall reserves.',
  };
}
