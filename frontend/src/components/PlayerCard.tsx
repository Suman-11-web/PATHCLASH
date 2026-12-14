import React from 'react';
import { Bot, Clock, User } from 'lucide-react';
import type { PlayerState, WallOrientation } from '../game-engine/types';
import { getRankTier } from '../utils/ranks';

interface PlayerCardProps {
  player: PlayerState;
  maxWalls: number;
  isActive: boolean;
  isWinner?: boolean;
  isThinking?: boolean;
  clockMs: number;
  hasClock: boolean;
  shortestDistance?: number;
  eloRating?: number;
  color: string;
  compact?: boolean;
  /** Retained as optional no-op prop for backward compatibility; wall controls live below the board */
  canDragWall?: boolean;
  onStartWallDrag?: (e: React.PointerEvent, orientation?: WallOrientation) => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PlayerCard: React.FC<PlayerCardProps> = React.memo(({
  player,
  maxWalls,
  isActive,
  isWinner = false,
  isThinking = false,
  clockMs,
  hasClock,
  shortestDistance,
  eloRating,
  color,
  compact = false,
}) => {
  const lowTime = hasClock && clockMs > 0 && clockMs <= 30000;
  const criticalTime = hasClock && isActive && clockMs > 0 && clockMs <= 15000;
  const isEliminated = Boolean(player.eliminated);
  const rankTier = typeof eloRating === 'number' ? getRankTier(eloRating) : null;

  return (
    <div
      className={`rounded-xl border transition-all duration-200 ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5'
      } ${
        isEliminated
          ? 'border-[var(--pc-border)] bg-[var(--pc-bg)]/40 opacity-55'
          : isWinner
            ? 'border-[#22C55E] bg-[#22C55E]/10'
            : isActive
              ? 'bg-[var(--pc-elevated)]'
              : 'border-[var(--pc-border)] bg-[var(--pc-surface)]'
      }`}
      style={
        !isEliminated && isActive && !isWinner
          ? {
              borderColor: `${color}CC`,
              boxShadow: `0 0 14px ${color}24`,
            }
          : isWinner
            ? { boxShadow: '0 0 18px rgba(34,197,94,0.18)' }
            : undefined
      }
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex shrink-0 items-center justify-center rounded-full border-2 border-white/85 shadow ${
              compact ? 'h-5 w-5' : 'h-6 w-6'
            }`}
            style={{ backgroundColor: color }}
          >
            {player.isAI ? (
              <Bot className={compact ? 'h-2.5 w-2.5 text-slate-950' : 'h-3 w-3 text-slate-950'} />
            ) : (
              <User className={compact ? 'h-2.5 w-2.5 text-white' : 'h-3 w-3 text-white'} />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`truncate font-semibold text-[var(--pc-text)] ${
                  compact ? 'text-xs' : 'text-sm'
                } ${isEliminated ? 'line-through' : ''}`}
              >
                {player.name}
              </span>
              {rankTier && !compact && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${rankTier.bgClass} ${rankTier.textClass} ${rankTier.borderClass}`}
                  title={`${rankTier.label} (${eloRating} Elo)`}
                >
                  <span>{rankTier.emblem}</span>
                  <span>{rankTier.label}</span>
                </span>
              )}
              {isEliminated && (
                <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                  Out
                </span>
              )}
              {!isEliminated && isActive && !isWinner && !compact && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider"
                  style={{ backgroundColor: `${color}26`, color }}
                >
                  <span
                    className="h-1.5 w-1.5 animate-pulse rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {isThinking ? 'Thinking' : 'Turn'}
                </span>
              )}
              {isWinner && (
                <span className="rounded-full bg-[#22C55E]/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#22C55E]">
                  Winner
                </span>
              )}
            </div>
            {typeof shortestDistance === 'number' && shortestDistance >= 0 && (
              <p className="text-[10px] text-[var(--pc-text-muted)]">
                Path:{' '}
                <span className="font-mono-num font-semibold text-[var(--pc-text)]">
                  {shortestDistance}
                </span>
              </p>
            )}
          </div>
        </div>

        {hasClock && (
          <div
            data-testid={`player-clock-${player.id}`}
            className={`font-mono-num flex shrink-0 items-center gap-1 rounded-lg border font-extrabold tracking-tight ${
              compact ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-1 text-sm'
            } ${
              criticalTime
                ? 'animate-pulse border-red-500/70 bg-red-500/25 text-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                : lowTime
                  ? 'border-red-500/40 bg-red-500/20 text-red-400'
                  : isActive
                    ? 'border-[var(--pc-border-strong)] bg-[var(--pc-bg)]/80 text-[var(--pc-text)]'
                    : 'border-transparent bg-[var(--pc-bg)]/50 text-[var(--pc-text-muted)]'
            }`}
          >
            <Clock className="h-3 w-3 opacity-75" />
            {formatClock(clockMs)}
          </div>
        )}
      </div>

      {/* Compact visual wall inventory indicator */}
      <div className={`flex items-center justify-between gap-2 ${compact ? 'mt-1.5' : 'mt-2'}`}>
        <div className="flex flex-1 items-center gap-0.5">
          {Array.from({ length: maxWalls }).map((_, idx) => {
            const available = idx < player.wallsRemaining;
            return (
              <span
                key={idx}
                className={`${compact ? 'h-1.5' : 'h-2'} flex-1 rounded-xs transition-all duration-200`}
                style={{
                  backgroundColor: available ? color : 'rgba(148,163,184,0.16)',
                  opacity: available ? 0.9 : 0.35,
                }}
              />
            );
          })}
        </div>
        <span
          data-testid={`walls-remaining-${player.id}`}
          className="font-mono-num shrink-0 text-[10px] font-bold text-[var(--pc-text-muted)]"
        >
          {player.wallsRemaining}/{maxWalls}
        </span>
      </div>
    </div>
  );
});
