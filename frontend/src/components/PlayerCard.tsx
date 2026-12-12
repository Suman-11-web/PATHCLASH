import React from 'react';
import { Bot, Clock, User } from 'lucide-react';
import type { PlayerState } from '../game-engine/types';

interface PlayerCardProps {
  player: PlayerState;
  maxWalls: number;
  isActive: boolean;
  isWinner?: boolean;
  isThinking?: boolean;
  clockMs: number;
  hasClock: boolean;
  shortestDistance?: number;
  color: string;
  compact?: boolean;
}

function formatClock(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const PlayerCard: React.FC<PlayerCardProps> = ({
  player,
  maxWalls,
  isActive,
  isWinner = false,
  isThinking = false,
  clockMs,
  hasClock,
  shortestDistance,
  color,
  compact = false,
}) => {
  const lowTime = hasClock && clockMs > 0 && clockMs <= 30000;

  return (
    <div
      className={`rounded-xl border transition-all duration-200 ${
        compact ? 'px-3 py-2' : 'p-3.5'
      } ${
        isWinner
          ? 'border-[#22C55E] bg-[#22C55E]/10 shadow-[0_0_20px_rgba(34,197,94,0.16)]'
          : isActive
            ? 'border-[#8B5CF6]/70 bg-[var(--pc-elevated)] shadow-[0_0_20px_rgba(139,92,246,0.14)]'
            : 'border-[var(--pc-border)] bg-[var(--pc-surface)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-white/80 shadow"
            style={{ backgroundColor: color }}
          >
            {player.isAI ? (
              <Bot className="h-3.5 w-3.5 text-slate-950" />
            ) : (
              <User className="h-3.5 w-3.5 text-white" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-[var(--pc-text)]">
                {player.name}
              </span>
              {isActive && !isWinner && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#A78BFA]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#8B5CF6]" />
                  {isThinking ? 'Thinking' : 'Turn'}
                </span>
              )}
              {isWinner && (
                <span className="rounded-full bg-[#22C55E]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
                  Winner
                </span>
              )}
            </div>
            {typeof shortestDistance === 'number' && shortestDistance >= 0 && (
              <p className="text-[11px] text-[var(--pc-text-muted)]">
                Shortest path: <span className="font-mono-num font-semibold text-[var(--pc-text)]">{shortestDistance}</span> steps
              </p>
            )}
          </div>
        </div>

        {hasClock && (
          <div
            className={`font-mono-num flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-bold ${
              lowTime
                ? 'bg-red-500/20 text-red-400'
                : isActive
                  ? 'bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                  : 'bg-[var(--pc-bg)]/60 text-[var(--pc-text-muted)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5 opacity-75" />
            {formatClock(clockMs)}
          </div>
        )}
      </div>

      {/* Visual wall inventory bars */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex flex-1 items-center gap-1">
          {Array.from({ length: maxWalls }).map((_, idx) => {
            const available = idx < player.wallsRemaining;
            return (
              <span
                key={idx}
                className="h-2.5 flex-1 rounded-xs transition-all duration-200"
                style={{
                  backgroundColor: available ? color : 'rgba(148,163,184,0.16)',
                  opacity: available ? 0.92 : 0.45,
                }}
              />
            );
          })}
        </div>
        <span className="font-mono-num shrink-0 text-xs font-semibold text-[var(--pc-text-muted)]">
          {player.wallsRemaining}/{maxWalls}
        </span>
      </div>
    </div>
  );
};
