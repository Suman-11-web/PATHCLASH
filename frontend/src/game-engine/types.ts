export type BoardSize = 7 | 9 | 11;

export type GoalEdge = 'TOP' | 'BOTTOM' | 'LEFT' | 'RIGHT';

export type WallOrientation = 'H' | 'V';

export interface Position {
  row: number;
  col: number;
}

export interface Wall {
  row: number;
  col: number;
  orientation: WallOrientation;
  placedBy?: number;
}

export interface PlayerState {
  id: number;
  name: string;
  position: Position;
  goalEdge: GoalEdge;
  wallsRemaining: number;
  color: string;
  isAI?: boolean;
  eliminated?: boolean;
}

export type MoveAction =
  | { type: 'pawn'; to: Position }
  | { type: 'wall'; wall: { row: number; col: number; orientation: WallOrientation } };

export interface MoveRecord {
  ply: number;
  playerId: number;
  action: MoveAction;
  notation: string;
  previousPosition?: Position;
  timestamp: number;
}

export type GameStatus = 'playing' | 'finished';

export type WinReason = 'goal_reached' | 'resignation' | 'timeout' | 'draw_agreement';

export interface GameConfig {
  boardSize: BoardSize;
  playerCount: 2 | 4;
  wallsPerPlayer: number;
  playerNames?: string[];
  playerColors?: string[];
}

export interface GameState {
  boardSize: BoardSize;
  players: PlayerState[];
  walls: Wall[];
  currentPlayerIndex: number;
  status: GameStatus;
  winnerId: number | null;
  winReason: WinReason | null;
  moveHistory: MoveRecord[];
  ply: number;
}

export interface ValidationResult {
  valid: boolean;
  code?:
    | 'GAME_OVER'
    | 'OUT_OF_BOUNDS'
    | 'INVALID_PAWN_MOVE'
    | 'NO_WALLS_LEFT'
    | 'WALL_OVERLAP'
    | 'WALL_CROSSING'
    | 'BLOCKS_PATH';
  reason?: string;
}

export interface PathResult {
  reachable: boolean;
  distance: number;
  path: Position[];
}
