import React, { useState } from 'react';
import { Volume2, VolumeX, Smile } from 'lucide-react';
import { useSettingsStore } from '../stores/useSettingsStore';
import { soundManager } from '../services/sound';

export const QUICK_EMOTES: readonly { emoji: string; label: string }[] = [
  { emoji: '🧱', label: 'Nice wall!' },
  { emoji: '🤔', label: 'Thinking...' },
  { emoji: '🔥', label: 'Close!' },
  { emoji: '👏', label: 'GG' },
  { emoji: '⚡', label: 'Fast!' },
  { emoji: '🎯', label: 'Nice move!' },
] as const;

export const AMBIENT_EMOJIS: readonly string[] = ['🔥', '👏', '😮', '😂', '🧠', '👑'] as const;

interface MatchEmoteBarProps {
  onSend: (emoji: string, label?: string) => void;
  disabled?: boolean;
  compact?: boolean;
}

export const MatchEmoteBar: React.FC<MatchEmoteBarProps> = ({
  onSend,
  disabled = false,
  compact = false,
}) => {
  const muteReactions = useSettingsStore((s) => s.muteReactions);
  const setMuteReactions = useSettingsStore((s) => s.setMuteReactions);
  const [cooldown, setCooldown] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const handleReact = (emoji: string, label = '') => {
    if (disabled || cooldown) return;
    soundManager.play('click');
    onSend(emoji, label);
    setCooldown(true);
    window.setTimeout(() => setCooldown(false), 1400);
  };

  return (
    <div
      className="pc-card relative z-10 p-2.5 sm:p-3"
      data-testid="match-emote-bar"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-muted)] hover:text-[var(--pc-text)] transition-colors"
        >
          <Smile className="w-3.5 h-3.5 text-violet-500" />
          <span>Reactions</span>
          {compact && (
            <span className="text-[10px] font-medium normal-case text-[var(--pc-muted)]">
              ({expanded ? 'less' : 'phrases'})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMuteReactions(!muteReactions)}
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
            muteReactions
              ? 'bg-rose-500/15 text-rose-500 border border-rose-500/25'
              : 'bg-[var(--pc-surface-2)] text-[var(--pc-muted)] hover:text-[var(--pc-text)] border border-[var(--pc-border)]'
          }`}
          title={muteReactions ? 'Unmute reaction flow' : 'Mute reaction flow'}
          aria-pressed={muteReactions}
        >
          {muteReactions ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
          <span>{muteReactions ? 'Muted' : 'Live'}</span>
        </button>
      </div>

      {/* Pure Ambient Emojis (always 1-tap) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {AMBIENT_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            disabled={disabled || cooldown}
            onClick={() => handleReact(emoji, '')}
            className="flex-1 min-w-[38px] h-9 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-2)]/70 hover:bg-violet-500/15 hover:border-violet-500/40 active:scale-95 transition-all text-base flex items-center justify-center disabled:opacity-45"
            title={`Send ${emoji}`}
            aria-label={`React with ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* 6 Non-Toxic Tactical Quick-Emotes */}
      {(!compact || expanded) && (
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {QUICK_EMOTES.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={disabled || cooldown}
              onClick={() => handleReact(item.emoji, item.label)}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-2)]/60 hover:bg-cyan-500/12 hover:border-cyan-500/35 active:scale-95 transition-all px-2 py-1.5 text-[11px] font-semibold text-[var(--pc-text)] flex items-center justify-center gap-1 truncate disabled:opacity-45"
            >
              <span>{item.emoji}</span>
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
