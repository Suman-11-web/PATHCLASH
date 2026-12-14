import React, { useEffect, useRef, useState } from 'react';
import { useSettingsStore } from '../stores/useSettingsStore';

export interface AmbientReactionEvent {
  id: string;
  emoji: string;
  label?: string;
  senderName?: string;
  /** 'up' = bottom player toward top opponent; 'down' = top opponent toward bottom player */
  direction: 'up' | 'down';
}

interface ActiveBurst {
  burstKey: string;
  emoji: string;
  label?: string;
  senderName?: string;
  direction: 'up' | 'down';
  createdAt: number;
}

interface AmbientEmojiFlowProps {
  events: AmbientReactionEvent[];
}

const PARTICLE_LANES = [
  { left: '8%', delayMs: 0, durationMs: 3200, sizeClass: 'text-3xl sm:text-4xl', driftPx: 18 },
  { left: '19%', delayMs: 220, durationMs: 3500, sizeClass: 'text-2xl sm:text-3xl', driftPx: -16 },
  { left: '81%', delayMs: 140, durationMs: 3400, sizeClass: 'text-3xl sm:text-4xl', driftPx: -20 },
  { left: '91%', delayMs: 340, durationMs: 3600, sizeClass: 'text-2xl sm:text-3xl', driftPx: 14 },
] as const;

const BURST_TTL_MS = 4100;

/**
 * Full-stage ambient background emoji flow (z-0, pointer-events-none, medium visibility).
 * Drifts smoothly from the reacting player's side toward the opposite player's side
 * behind the game board without ever obstructing gameplay or capturing clicks.
 */
export const AmbientEmojiFlow: React.FC<AmbientEmojiFlowProps> = ({ events }) => {
  const muteReactions = useSettingsStore((s) => s.muteReactions);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const [bursts, setBursts] = useState<ActiveBurst[]>([]);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (muteReactions || events.length === 0) return;

    const fresh: ActiveBurst[] = [];
    for (const ev of events) {
      if (seenIdsRef.current.has(ev.id)) continue;
      seenIdsRef.current.add(ev.id);
      fresh.push({
        burstKey: `${ev.id}-${Date.now()}`,
        emoji: ev.emoji,
        label: ev.label,
        senderName: ev.senderName,
        direction: ev.direction,
        createdAt: Date.now(),
      });
    }

    if (fresh.length === 0) return;
    setBursts((prev) => [...prev.slice(-6), ...fresh]);

    const timer = window.setTimeout(() => {
      const cutoff = Date.now() - BURST_TTL_MS + 100;
      setBursts((prev) => prev.filter((b) => b.createdAt > cutoff));
    }, BURST_TTL_MS);

    return () => window.clearTimeout(timer);
  }, [events, muteReactions]);

  if (muteReactions || bursts.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
      data-testid="ambient-emoji-flow"
    >
      {bursts.map((burst) => {
        const animName =
          burst.direction === 'up' ? 'pc-emoji-flow-up' : 'pc-emoji-flow-down';
        return (
          <React.Fragment key={burst.burstKey}>
            {PARTICLE_LANES.map((lane, idx) => (
              <span
                key={`${burst.burstKey}-${idx}`}
                className={`absolute ${lane.sizeClass} will-change-transform`}
                style={{
                  left: lane.left,
                  top: burst.direction === 'up' ? '92%' : '4%',
                  opacity: reducedMotion ? 0.36 : 0,
                  ['--pc-drift' as string]: `${lane.driftPx}px`,
                  animation: reducedMotion
                    ? undefined
                    : `${animName} ${lane.durationMs}ms cubic-bezier(0.22, 0.61, 0.36, 1) ${lane.delayMs}ms forwards`,
                }}
              >
                {burst.emoji}
              </span>
            ))}

            {burst.label && (
              <div
                className="absolute left-1/2 -translate-x-1/2 rounded-full border border-[var(--pc-border)] bg-[var(--pc-surface)]/80 px-3.5 py-1.5 text-xs font-semibold text-[var(--pc-text)] shadow-sm backdrop-blur-sm will-change-transform"
                style={{
                  top: burst.direction === 'up' ? '86%' : '10%',
                  opacity: reducedMotion ? 0.42 : 0,
                  animation: reducedMotion
                    ? undefined
                    : `${animName} 3100ms cubic-bezier(0.22, 0.61, 0.36, 1) 80ms forwards`,
                }}
              >
                <span className="mr-1.5">{burst.emoji}</span>
                <span>{burst.label}</span>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
