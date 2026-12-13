import React, { useEffect, useState } from 'react';
import { Check, LogIn, LogOut, Mail, ShieldCheck, UserPlus, UserRound, X } from 'lucide-react';
import { useAuthStore } from '../stores/useAuthStore';

const AVATAR_SWATCHES = ['#8B5CF6', '#22D3EE', '#22C55E', '#F59E0B', '#EC4899', '#3B82F6'];

type AuthTab = 'guest' | 'login' | 'register';

interface PlayerNameModalProps {
  open: boolean;
  onClose: () => void;
}

export const PlayerNameModal: React.FC<PlayerNameModalProps> = ({ open, onClose }) => {
  const {
    profile,
    loading,
    error,
    setPlayerIdentity,
    registerWithEmail,
    login,
    logout,
    clearError,
  } = useAuthStore();

  const [tab, setTab] = useState<AuthTab>('guest');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color ?? '#8B5CF6');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  useEffect(() => {
    if (open) {
      setDisplayName(profile?.display_name ?? '');
      setAvatarColor(profile?.avatar_color ?? '#8B5CF6');
      setPassword('');
      setLoginPassword('');
      setTab('guest');
      clearError();
    }
  }, [open, profile, clearError]);

  if (!open) return null;

  const isPermanent = Boolean(profile && !profile.is_guest);

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await setPlayerIdentity(displayName, avatarColor);
    if (ok) onClose();
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await registerWithEmail(displayName, email, password, avatarColor);
    if (ok) onClose();
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await login(loginIdentifier, loginPassword);
    if (ok) onClose();
  };

  const handleLogout = async () => {
    await logout();
    setDisplayName('');
    setEmail('');
    setPassword('');
    setLoginIdentifier('');
    setLoginPassword('');
    setTab('guest');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Player Identity & Account"
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--pc-border)] pb-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: avatarColor }}
            >
              <UserRound className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-[var(--pc-text)]">Player Account</h2>
              <p className="text-[11px] text-[var(--pc-text-muted)]">
                Play instantly as Guest (temporary) or with a Permanent Email Account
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

        {/* Active Permanent Account Banner */}
        {isPermanent && profile && (
          <div
            data-testid="permanent-account-banner"
            className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-bold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Permanent Account Active
              </div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">
                {profile.display_name}
                {profile.email ? ` · ${profile.email}` : ''}
              </div>
            </div>
            <button
              type="button"
              data-testid="account-logout-btn"
              onClick={() => void handleLogout()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--pc-text)] hover:border-red-400"
            >
              <LogOut className="h-3 w-3" /> Sign Out
            </button>
          </div>
        )}

        {/* Mode Tabs: Guest (Temporary) | Email Login | Create Permanent */}
        <div className="mt-3.5 grid grid-cols-3 gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-1">
          <button
            type="button"
            data-testid="auth-tab-guest"
            onClick={() => {
              setTab('guest');
              clearError();
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              tab === 'guest'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            {isPermanent ? 'Edit Name' : 'Guest'}
          </button>
          <button
            type="button"
            data-testid="auth-tab-login"
            onClick={() => {
              setTab('login');
              clearError();
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              tab === 'login'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Email Login
          </button>
          <button
            type="button"
            data-testid="auth-tab-register"
            onClick={() => {
              setTab('register');
              clearError();
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
              tab === 'register'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Permanent
          </button>
        </div>

        {/* Tab 1: Guest (Temporary) or Edit Display Name */}
        {tab === 'guest' && (
          <form onSubmit={handleGuestSubmit} className="mt-4 space-y-4">
            {!isPermanent && (
              <p className="text-[11px] text-[var(--pc-text-muted)]">
                Guest sessions are temporary and let you play immediately without an email or password.
              </p>
            )}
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
                        selected ? 'ring-2 ring-[#8B5CF6] ring-offset-2 ring-offset-[var(--pc-surface)]' : ''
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
                {loading ? 'Saving…' : isPermanent ? 'Save Name' : 'Continue as Guest'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Permanent Email Login */}
        {tab === 'login' && (
          <form onSubmit={handleLoginSubmit} className="mt-4 space-y-3.5">
            <p className="text-[11px] text-[var(--pc-text-muted)]">
              Sign in with your permanent email and password to restore your rating, matches, and profile across devices.
            </p>
            <div>
              <label
                htmlFor="pc-login-email-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Email Address (or Username)
              </label>
              <input
                id="pc-login-email-input"
                data-testid="login-email-input"
                type="text"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="you@example.com"
                required
                autoFocus
                className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
            </div>

            <div>
              <label
                htmlFor="pc-login-password-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Password
              </label>
              <input
                id="pc-login-password-input"
                data-testid="login-password-input"
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter your password"
                required
                className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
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
                data-testid="submit-email-login-btn"
                disabled={loading || !loginIdentifier.trim() || !loginPassword}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <Mail className="h-3.5 w-3.5" />
                {loading ? 'Signing in…' : 'Sign In'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 3: Create Permanent Email Account (Name + Email + Password) */}
        {tab === 'register' && (
          <form onSubmit={handleRegisterSubmit} className="mt-4 space-y-3.5">
            <p className="text-[11px] text-[var(--pc-text-muted)]">
              Save your ranked points permanently. Only your display name and points appear on Rankings — your email stays completely private.
            </p>
            <div>
              <label
                htmlFor="pc-reg-name-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Display Name
              </label>
              <input
                id="pc-reg-name-input"
                data-testid="register-name-input"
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
              <label
                htmlFor="pc-reg-email-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Email Address (Private)
              </label>
              <input
                id="pc-reg-email-input"
                data-testid="register-email-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
            </div>

            <div>
              <label
                htmlFor="pc-reg-password-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Password (8+ characters)
              </label>
              <input
                id="pc-reg-password-input"
                data-testid="register-password-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
                className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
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
                data-testid="submit-email-register-btn"
                disabled={loading || displayName.trim().length < 2 || !email.includes('@') || password.length < 8}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {loading ? 'Creating…' : 'Create Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
