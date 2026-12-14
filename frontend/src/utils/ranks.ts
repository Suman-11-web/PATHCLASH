export type RankTierId = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond' | 'grandmaster';

export interface RankTier {
  id: RankTierId;
  label: string;
  shortLabel: string;
  minElo: number;
  nextElo: number | null;
  color: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  emblem: string;
}

export const RANK_TIERS: readonly RankTier[] = [
  {
    id: 'bronze',
    label: 'Bronze',
    shortLabel: 'BRZ',
    minElo: 0,
    nextElo: 1100,
    color: '#CD7F32',
    bgClass: 'bg-amber-900/20',
    borderClass: 'border-amber-700/45',
    textClass: 'text-amber-600 dark:text-amber-400',
    emblem: '🛡️',
  },
  {
    id: 'silver',
    label: 'Silver',
    shortLabel: 'SLV',
    minElo: 1100,
    nextElo: 1300,
    color: '#94A3B8',
    bgClass: 'bg-slate-400/15',
    borderClass: 'border-slate-400/45',
    textClass: 'text-slate-600 dark:text-slate-300',
    emblem: '⚔️',
  },
  {
    id: 'gold',
    label: 'Gold',
    shortLabel: 'GLD',
    minElo: 1300,
    nextElo: 1500,
    color: '#F59E0B',
    bgClass: 'bg-amber-500/15',
    borderClass: 'border-amber-500/45',
    textClass: 'text-amber-600 dark:text-amber-300',
    emblem: '🏅',
  },
  {
    id: 'platinum',
    label: 'Platinum',
    shortLabel: 'PLT',
    minElo: 1500,
    nextElo: 1700,
    color: '#22D3EE',
    bgClass: 'bg-cyan-500/15',
    borderClass: 'border-cyan-400/45',
    textClass: 'text-cyan-600 dark:text-cyan-300',
    emblem: '💠',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    shortLabel: 'DMD',
    minElo: 1700,
    nextElo: 1900,
    color: '#8B5CF6',
    bgClass: 'bg-violet-500/15',
    borderClass: 'border-violet-400/50',
    textClass: 'text-violet-600 dark:text-violet-300',
    emblem: '💎',
  },
  {
    id: 'grandmaster',
    label: 'Grandmaster',
    shortLabel: 'GM',
    minElo: 1900,
    nextElo: null,
    color: '#F43F5E',
    bgClass: 'bg-rose-500/15',
    borderClass: 'border-rose-400/55',
    textClass: 'text-rose-600 dark:text-rose-300',
    emblem: '👑',
  },
] as const;

export function getRankTier(elo: number): RankTier {
  let matched = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (elo >= tier.minElo) {
      matched = tier;
    }
  }
  return matched;
}

export function getTierProgressPercent(elo: number): number {
  const tier = getRankTier(elo);
  if (tier.nextElo === null) return 100;
  const span = Math.max(1, tier.nextElo - tier.minElo);
  return Math.max(0, Math.min(100, Math.round(((elo - tier.minElo) / span) * 100)));
}

export interface EarnableCosmetic {
  id: string;
  title: string;
  category: 'Pawn Trail' | 'Victory Aura' | 'Player Title' | 'Wall Effect';
  requirement: string;
  icon: string;
  unlocked: boolean;
  progressText: string;
}

export function getEarnableCosmetics(stats: {
  wins: number;
  elo: number;
  puzzlesSolved: number;
  dailyStreak: number;
}): EarnableCosmetic[] {
  return [
    {
      id: 'trail-spark',
      title: 'Velocity Spark Trail',
      category: 'Pawn Trail',
      requirement: 'Win 3 online matches',
      icon: '⚡',
      unlocked: stats.wins >= 3,
      progressText: `${Math.min(stats.wins, 3)}/3 wins`,
    },
    {
      id: 'aura-daily',
      title: 'Daily Tactician Aura',
      category: 'Victory Aura',
      requirement: 'Reach a 3-day Daily Clash streak',
      icon: '🔥',
      unlocked: stats.dailyStreak >= 3,
      progressText: `${Math.min(stats.dailyStreak, 3)}/3 streak`,
    },
    {
      id: 'wall-prism',
      title: 'Prism Barricade Glow',
      category: 'Wall Effect',
      requirement: 'Solve 10 Tactical Puzzles',
      icon: '🧱',
      unlocked: stats.puzzlesSolved >= 10,
      progressText: `${Math.min(stats.puzzlesSolved, 10)}/10 puzzles`,
    },
    {
      id: 'title-gold',
      title: 'Gold Tactician Crest',
      category: 'Player Title',
      requirement: 'Reach Gold Tier (1300+ ELO)',
      icon: '🏅',
      unlocked: stats.elo >= 1300,
      progressText: `${stats.elo}/1300 ELO`,
    },
    {
      id: 'aura-diamond',
      title: 'Diamond Pulse Ring',
      category: 'Victory Aura',
      requirement: 'Reach Diamond Tier (1700+ ELO)',
      icon: '💎',
      unlocked: stats.elo >= 1700,
      progressText: `${stats.elo}/1700 ELO`,
    },
    {
      id: 'title-gm',
      title: 'Grandmaster Crown',
      category: 'Player Title',
      requirement: 'Reach Grandmaster (1900+ ELO)',
      icon: '👑',
      unlocked: stats.elo >= 1900,
      progressText: `${stats.elo}/1900 ELO`,
    },
  ];
}
