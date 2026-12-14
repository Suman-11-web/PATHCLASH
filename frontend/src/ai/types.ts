import type { GameState, MoveAction } from '../game-engine/types';

export type AIDifficulty = 'beginner' | 'casual' | 'intermediate' | 'advanced' | 'expert';

export interface AIDifficultyMeta {
  id: AIDifficulty;
  level: number;
  label: string;
  tagline: string;
  description: string;
  eloEstimate: number;
}

export const AI_DIFFICULTIES: readonly AIDifficultyMeta[] = [
  {
    id: 'beginner',
    level: 1,
    label: 'Beginner',
    tagline: 'Simple legal moves',
    description: 'Learns the board with basic forward steps and occasional walls.',
    eloEstimate: 900,
  },
  {
    id: 'casual',
    level: 2,
    label: 'Casual',
    tagline: 'Shortest-path strategy',
    description: 'Follows optimal BFS routes and drops reactive defensive walls.',
    eloEstimate: 1150,
  },
  {
    id: 'intermediate',
    level: 3,
    label: 'Intermediate',
    tagline: 'Pawn & wall tactics',
    description: 'Balances path-racing with tactical wall efficiency evaluation.',
    eloEstimate: 1400,
  },
  {
    id: 'advanced',
    level: 4,
    label: 'Advanced',
    tagline: 'Minimax + Alpha-Beta',
    description: 'Looks multiple plies ahead with Alpha-Beta pruning and move ordering.',
    eloEstimate: 1650,
  },
  {
    id: 'expert',
    level: 5,
    label: 'Expert',
    tagline: 'Iterative deepening + TT',
    description: 'Time-budgeted iterative deepening with transposition table caching.',
    eloEstimate: 1900,
  },
] as const;

export type BotPersonality = 'balanced' | 'sprinter' | 'architect' | 'tactician';

export interface BotPersonalityMeta {
  id: BotPersonality;
  icon: string;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
}

export const BOT_PERSONALITIES: readonly BotPersonalityMeta[] = [
  {
    id: 'balanced',
    icon: '⚖️',
    label: 'Classic Balanced',
    shortLabel: 'Balanced',
    tagline: 'All-round PathBot',
    description: 'Adapts cleanly between racing and tactical walls.',
  },
  {
    id: 'sprinter',
    icon: '⚡',
    label: 'The Sprinter',
    shortLabel: 'Sprinter',
    tagline: 'Pure speed, minimal walls',
    description: 'Races straight for the goal edge and saves walls for emergencies.',
  },
  {
    id: 'architect',
    icon: '🧱',
    label: 'The Architect',
    shortLabel: 'Architect',
    tagline: 'Heavy maze-trapper',
    description: 'Builds interlocking corridors early to reroute and trap opponents.',
  },
  {
    id: 'tactician',
    icon: '🧠',
    label: 'The Tactician',
    shortLabel: 'Tactician',
    tagline: 'Endgame & jump specialist',
    description: 'Maximizes mobility, pawn jumps, and lethal endgame tempo traps.',
  },
] as const;

export interface AIRequest {
  requestId: string;
  state: GameState;
  difficulty: AIDifficulty;
  personality?: BotPersonality;
  timeBudgetMs?: number;
}

export interface AIResult {
  requestId: string;
  move: MoveAction;
  depthReached: number;
  nodesEvaluated: number;
  evaluation: number;
  elapsedMs: number;
}
