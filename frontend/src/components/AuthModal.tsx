import React, { useState } from 'react';
import { LogIn, ShieldCheck, UserPlus, UserRound, X } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

interface AuthModalProps {
  open: boolean;
  initialTab?: 'login' | 'register';
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialTab = 'login',
  onClose,
}) => {
  const { login, register, continueAsGuest, loading, error, clearError } = useAuthStore();
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok =
      tab === 'login'
        ? await login(username, password)
        : await register(username, password, displayName || username);
    if (ok) {
      setUsername('');
      setPassword('');
      setDisplayName('');
      onClose();
    }
  };

  const handleGuest = async () => {
    const ok = await continueAsGuest();
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="PathClash Account"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => {
            clearError();
            onClose();
          }}
          aria-label="Close modal"
          className="absolute top-4 right-4 rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="mb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#8B5CF6]/15 px-2.5 py-1 text-[11px] font-semibold text-[#A78BFA]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Ranked & Online Sync
          </div>
          <h2 className="mt-2.5 text-xl font-extrabold text-[var(--pc-text)]">
            {tab === 'login' ? 'Sign in to PathClash' : 'Create your account'}
          </h2>
          <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
            Track your Elo rating, match history, and compete in Ranked Arena.
          </p>
        </div>

        {/* Tab switch */}
        <div className="mb-4 grid grid-cols-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 p-1">
          <button
            type="button"
            onClick={() => {
              clearError();
              setTab('login');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              tab === 'login'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" /> Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              clearError();
              setTab('register');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
              tab === 'register'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" /> Register
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-medium text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]">
              Username
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. strategist_01"
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3.5 py-2.5 text-sm text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]">
                Display Name (optional)
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Shown on board"
                className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3.5 py-2.5 text-sm text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]">
              Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3.5 py-2.5 text-sm text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="mt-1 w-full rounded-xl bg-[#8B5CF6] py-2.5 text-sm font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
          >
            {loading ? 'Please wait…' : tab === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-4 border-t border-[var(--pc-border)] pt-4">
          <button
            type="button"
            disabled={loading}
            onClick={handleGuest}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] py-2.5 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[#22D3EE]"
          >
            <UserRound className="h-3.5 w-3.5 text-[#22D3EE]" />
            Continue as Guest (Quick Play & Friend Rooms)
          </button>
        </div>
      </div>
    </div>
  );
};
