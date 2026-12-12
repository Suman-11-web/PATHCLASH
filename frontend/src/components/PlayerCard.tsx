import React from 'react';
import { Bot, Clock, GripHorizontal, User } from 'lucide-react';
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
  canDragWall?: boolean;
  onStartWallDrag?: (e: React.PointerEvent) => void;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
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
  canDragWall = false,
  onStartWallDrag,
}) => {
  const lowTime = hasClock && clockMs > 0 && clockMs <= 30000;
  const isEliminated = Boolean(player.eliminated);
  const draggable = canDragWall && !isEliminated && player.wallsRemaining > 0 && Boolean(onStartWallDrag);

  return (
    <div
      className={`rounded-xl border transition-all duration-200 ${
        compact ? 'px-2.5 py-2' : 'p-3.5'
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
              boxShadow: `0 0 18px ${color}29`,
            }
          : isWinner
            ? { boxShadow: '0 0 20px rgba(34,197,94,0.18)' }
            : undefined
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-white/85 shadow"
            style={{ backgroundColor: color }}
          >
            {player.isAI ? (
              <Bot className="h-3.5 w-3.5 text-slate-950" />
            ) : (
              <User className="h-3.5 w-3.5 text-white" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className={`truncate text-sm font-semibold text-[var(--pc-text)] ${
                  isEliminated ? 'line-through' : ''
                }`}
              >
                {player.name}
              </span>
              {isEliminated && (
                <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  Out
                </span>
              )}
              {!isEliminated && isActive && !isWinner && (
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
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
                <span className="rounded-full bg-[#22C55E]/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#22C55E]">
                  Winner
                </span>
              )}
            </div>
            {typeof shortestDistance === 'number' && shortestDistance >= 0 && (
              <p className="text-[11px] text-[var(--pc-text-muted)]">
                Path:{' '}
                <span className="font-mono-num font-semibold text-[var(--pc-text)]">
                  {shortestDistance}
                </span>{' '}
                steps
              </p>
            )}
          </div>
        </div>

        {hasClock && (
          <div
            className={`font-mono-num flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-sm font-extrabold tracking-tight ${
              lowTime
                ? 'border-red-500/40 bg-red-500/20 text-red-300'
                : isActive
                  ? 'border-white/15 bg-[var(--pc-bg)]/80 text-[var(--pc-text)]'
                  : 'border-transparent bg-[var(--pc-bg)]/50 text-[var(--pc-text-muted)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5 opacity-75" />
            {formatClock(clockMs)}
          </div>
        )}
      </div>

      {/* Visual wall inventory bars (draggable when it's this player's turn) */}
      <div
        data-testid={draggable ? 'draggable-wall-inventory' : undefined}
        onPointerDown={draggable ? onStartWallDrag : undefined}
        title={draggable ? 'Drag a barricade onto the board to place' : undefined}
        className={`mt-2 flex items-center justify-between gap-2 rounded-lg transition ${
          draggable
            ? 'cursor-grab touch-none bg-[var(--pc-bg)]/35 px-1.5 py-1 hover:bg-[var(--pc-bg)]/60 active:cursor-grabbing'
            : ''
        }`}
      >
        {draggable && (
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 opacity-70" style={{ color }} />
        )}
        <div className="flex flex-1 items-center gap-1">
          {Array.from({ length: maxWalls }).map((_, idx) => {
            const available = idx < player.wallsRemaining;
            return (
              <span
                key={idx}
                className="h-2.5 flex-1 rounded-xs transition-all duration-200"
                style={{
                  backgroundColor: available ? color : 'rgba(148,163,184,0.16)',
                  opacity: available ? 0.92 : 0.4,
                }}
              />
            );
          })}
        </div>
        <span className="font-mono-num shrink-0 text-[11px] font-bold text-[var(--pc-text-muted)]">
          {player.wallsRemaining}/{maxWalls}
        </span>
      </div>
    </div>
  );
};
