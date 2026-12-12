import React, { useEffect, useState } from 'react';
import { Check, UserRound, X } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

const AVATAR_SWATCHES = ['#8B5CF6', '#22D3EE', '#22C55E', '#F59E0B', '#EC4899', '#3B82F6'];

interface PlayerNameModalProps {
  open: boolean;
  onClose: () => void;
}

export const PlayerNameModal: React.FC<PlayerNameModalProps> = ({ open, onClose }) => {
  const { profile, loading, error, setPlayerIdentity, clearError } = useAuthStore();
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color ?? '#8B5CF6');

  useEffect(() => {
    if (open) {
      setDisplayName(profile?.display_name ?? '');
      setAvatarColor(profile?.avatar_color ?? '#8B5CF6');
      clearError();
    }
  }, [open, profile, clearError]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await setPlayerIdentity(displayName, avatarColor);
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Player Identity"
    >
      <div className="w-full max-w-sm rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--pc-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: avatarColor }}
            >
              <UserRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--pc-text)]">Player Name</h2>
              <p className="text-[11px] text-[var(--pc-text-muted)]">
                Shown in rooms, live matches & leaderboards
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="pc-player-name-input"
              className="mb-1.5 block text-xs font-semibold text-[var(--pc-text-muted)]"
            >
              Display Name
            </label>
            <input
              id="pc-player-name-input"
              data-testid="player-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. GrandStrategist"
              minLength={2}
              maxLength={24}
              required
              autoFocus
              className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">
              Badge Color
            </div>
            <div className="flex items-center gap-2">
              {AVATAR_SWATCHES.map((swatch) => {
                const selected = avatarColor.toLowerCase() === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setAvatarColor(swatch)}
                    aria-label={`Select color ${swatch}`}
                    className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--pc-surface)]' : ''
                    }`}
                    style={{ backgroundColor: swatch }}
                  >
                    {selected && <Check className="h-3.5 w-3.5 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-player-name-btn"
              disabled={loading || displayName.trim().length < 2}
              className="rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
            >
              {loading ? 'Saving…' : 'Save Name'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
