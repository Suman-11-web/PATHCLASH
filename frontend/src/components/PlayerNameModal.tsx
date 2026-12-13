import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Pencil,
  Settings,
  ShieldCheck,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';

type AuthView = 'choose' | 'guest' | 'login' | 'register' | 'forgot' | 'account_menu' | 'edit_name';

export interface PlayerNameModalProps {
  open: boolean;
  onClose: () => void;
  onNavigateProfile?: () => void;
  onNavigateMatchHistory?: () => void;
  onNavigateAccountSettings?: () => void;
  onNavigateChangePassword?: () => void;
}

export const PlayerNameModal: React.FC<PlayerNameModalProps> = ({
  open,
  onClose,
  onNavigateProfile,
  onNavigateMatchHistory,
  onNavigateAccountSettings,
  onNavigateChangePassword,
}) => {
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

  const isPermanent = Boolean(profile && !profile.is_guest);

  const [view, setView] = useState<AuthView>('choose');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);

  useEffect(() => {
    if (open) {
      setDisplayName(profile?.display_name ?? '');
      setPassword('');
      setLoginPassword('');
      setShowRegisterPassword(false);
      setShowLoginPassword(false);
      setForgotMessage(null);
      setForgotError(null);
      setResetToken('');
      setResetNewPassword('');
      setView(profile && !profile.is_guest ? 'account_menu' : 'choose');
      clearError();
    }
  }, [open, profile, clearError]);

  if (!open) return null;

  const goBack = () => {
    clearError();
    setForgotError(null);
    setForgotMessage(null);
    setView(isPermanent ? 'account_menu' : 'choose');
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await setPlayerIdentity(displayName, profile?.avatar_color ?? '#8B5CF6');
    if (ok) onClose();
  };

  const handleEditNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await setPlayerIdentity(displayName, profile?.avatar_color ?? '#8B5CF6');
    if (ok) setView('account_menu');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await registerWithEmail(displayName, email, password, profile?.avatar_color ?? '#8B5CF6');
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
    setView('choose');
    onClose();
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) return;
    setForgotBusy(true);
    setForgotError(null);
    setForgotMessage(null);
    try {
      const res = await api.requestPasswordReset(forgotEmail.trim());
      setForgotMessage(
        res.message ||
          'If an account matches that email, password recovery instructions have been issued.'
      );
      if (res.debug_reset_token) {
        setResetToken(res.debug_reset_token);
      }
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Unable to start password recovery.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetToken.trim() || resetNewPassword.length < 8) return;
    setForgotBusy(true);
    setForgotError(null);
    try {
      await api.confirmPasswordReset(resetToken.trim(), resetNewPassword);
      setForgotMessage('Password updated. You can now sign in with your new password.');
      setResetToken('');
      setResetNewPassword('');
      setLoginIdentifier(forgotEmail.trim());
      setView('login');
    } catch (err) {
      setForgotError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setForgotBusy(false);
    }
  };

  const showBackButton =
    view === 'guest' ||
    view === 'login' ||
    view === 'register' ||
    view === 'forgot' ||
    view === 'edit_name';

  const headerTitle = (() => {
    switch (view) {
      case 'account_menu':
        return 'Account';
      case 'edit_name':
        return 'Edit Display Name';
      case 'guest':
        return profile?.is_guest ? 'Guest Display Name' : 'Play as Guest';
      case 'login':
        return 'Log In';
      case 'register':
        return 'Create Account';
      case 'forgot':
        return 'Reset Password';
      default:
        return 'Player Account';
    }
  })();

  const headerSubtitle = (() => {
    switch (view) {
      case 'account_menu':
        return 'Manage your permanent PathClash account';
      case 'edit_name':
        return 'Update how other players see you';
      case 'guest':
        return 'Instant play without email or password';
      case 'login':
        return 'Sign in with your email and password';
      case 'register':
        return profile?.is_guest
          ? 'Save your current guest history & rating'
          : 'Keep your rating and matches across devices';
      case 'forgot':
        return 'Recover access to your permanent account';
      default:
        return 'Play instantly as Guest or sign in permanently';
    }
  })();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={headerTitle}
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--pc-border)] pb-3">
          <div className="flex items-center gap-2.5">
            {showBackButton ? (
              <button
                type="button"
                onClick={goBack}
                aria-label="Back"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold text-white"
                style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
              >
                {profile?.display_name ? (
                  profile.display_name.slice(0, 1).toUpperCase()
                ) : (
                  <UserRound className="h-4 w-4" />
                )}
              </span>
            )}
            <div>
              <h2 className="text-sm font-bold text-[var(--pc-text)]">{headerTitle}</h2>
              <p className="text-[11px] text-[var(--pc-text-muted)]">{headerSubtitle}</p>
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

        {/* View 1: Permanent User Account Menu */}
        {view === 'account_menu' && isPermanent && profile && (
          <div data-testid="permanent-account-menu" className="mt-4 space-y-3">
            <div
              data-testid="permanent-account-banner"
              className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Permanent Account
                </div>
                <div className="truncate text-sm font-bold text-[var(--pc-text)]">
                  {profile.display_name}
                </div>
                {profile.email && (
                  <div className="truncate text-[11px] text-[var(--pc-text-muted)]">
                    {profile.email}
                  </div>
                )}
              </div>
              <button
                type="button"
                data-testid="account-edit-name-btn"
                onClick={() => {
                  setDisplayName(profile.display_name);
                  clearError();
                  setView('edit_name');
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pc-text)] hover:border-[#8B5CF6]"
              >
                <Pencil className="h-3 w-3" /> Edit Name
              </button>
            </div>

            <div className="divide-y divide-[var(--pc-border)] overflow-hidden rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60">
              <button
                type="button"
                data-testid="account-menu-profile"
                onClick={() => {
                  onClose();
                  onNavigateProfile?.();
                }}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--pc-text)] transition hover:bg-[var(--pc-elevated)]"
              >
                <span className="flex items-center gap-2.5">
                  <UserRound className="h-4 w-4 text-[#8B5CF6]" />
                  Profile
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
              </button>

              <button
                type="button"
                data-testid="account-menu-history"
                onClick={() => {
                  onClose();
                  onNavigateMatchHistory?.();
                }}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--pc-text)] transition hover:bg-[var(--pc-elevated)]"
              >
                <span className="flex items-center gap-2.5">
                  <History className="h-4 w-4 text-[#22D3EE]" />
                  Match History
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
              </button>

              <button
                type="button"
                data-testid="account-menu-settings"
                onClick={() => {
                  onClose();
                  onNavigateAccountSettings?.();
                }}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--pc-text)] transition hover:bg-[var(--pc-elevated)]"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="h-4 w-4 text-amber-400" />
                  Account Settings
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
              </button>

              <button
                type="button"
                data-testid="account-menu-password"
                onClick={() => {
                  onClose();
                  onNavigateChangePassword?.();
                }}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--pc-text)] transition hover:bg-[var(--pc-elevated)]"
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4 text-emerald-400" />
                  Change Password
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
              </button>
            </div>

            <button
              type="button"
              data-testid="account-logout-btn"
              onClick={() => void handleLogout()}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-400 transition hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        )}

        {/* Edit Display Name (Permanent User) */}
        {view === 'edit_name' && isPermanent && (
          <form onSubmit={handleEditNameSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="pc-edit-name-input"
                className="mb-1.5 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Display Name
              </label>
              <input
                id="pc-edit-name-input"
                data-testid="player-name-input"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                minLength={2}
                maxLength={24}
                required
                autoFocus
                className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
              <p className="mt-1.5 text-[11px] text-[var(--pc-text-muted)]">
                Customize your badge color anytime in Account Settings.
              </p>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={goBack}
                className="rounded-xl border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="save-player-name-btn"
                disabled={loading || displayName.trim().length < 2}
                className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                {loading ? 'Saving…' : 'Save Name'}
              </button>
            </div>
          </form>
        )}

        {/* View 2: Clean Account Chooser (Guest or Unauthenticated — NO 3-tab modal) */}
        {view === 'choose' && !isPermanent && (
          <div data-testid="auth-choose-view" className="mt-4 space-y-3">
            {profile?.is_guest && (
              <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/70 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--pc-text)]">
                    Playing as {profile.display_name}
                  </span>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                    Temporary Guest
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
                  Temporary guest sessions may not be recoverable if browser data is cleared. Create a permanent account to keep your stats and match history.
                </p>
              </div>
            )}

            <button
              type="button"
              data-testid="auth-choose-guest"
              onClick={() => {
                clearError();
                setView('guest');
              }}
              className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)]/70 px-4 py-3 text-left transition hover:border-[#8B5CF6]"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                  <UserRound className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--pc-text)]">
                    {profile?.is_guest ? 'Continue as Guest (Edit Name)' : 'Continue as Guest'}
                  </div>
                  <div className="text-[11px] text-[var(--pc-text-muted)]">
                    Play immediately · no email or password
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--pc-text-muted)]" />
            </button>

            <button
              type="button"
              data-testid="auth-choose-login"
              onClick={() => {
                clearError();
                setView('login');
              }}
              className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)]/70 px-4 py-3 text-left transition hover:border-[#8B5CF6]"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#22D3EE]/15 text-[#22D3EE]">
                  <LogIn className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold text-[var(--pc-text)]">Log In</div>
                  <div className="text-[11px] text-[var(--pc-text-muted)]">
                    Sign in to an existing permanent account
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-[var(--pc-text-muted)]" />
            </button>

            <button
              type="button"
              data-testid="auth-choose-register"
              onClick={() => {
                clearError();
                setView('register');
              }}
              className="flex w-full items-center justify-between rounded-xl bg-[#8B5CF6] px-4 py-3 text-left text-white transition hover:bg-[#7C3AED]"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15">
                  <UserPlus className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-xs font-bold">
                    {profile?.is_guest ? 'Create Permanent Account' : 'Create Account'}
                  </div>
                  <div className="text-[11px] text-white/80">
                    {profile?.is_guest
                      ? 'Keep your current guest rating & match history'
                      : 'Save rating, history & achievements across devices'}
                  </div>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-white/80" />
            </button>
          </div>
        )}

        {/* View 3: Guest Display Name */}
        {view === 'guest' && !isPermanent && (
          <form onSubmit={handleGuestSubmit} className="mt-4 space-y-4">
            <p className="text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
              Temporary guest sessions let you play immediately without registering, but may not be recoverable if browser data is cleared.
            </p>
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
                className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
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
                onClick={goBack}
                className="rounded-xl border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                Back
              </button>
              <button
                type="submit"
                data-testid="save-player-name-btn"
                disabled={loading || displayName.trim().length < 2}
                className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                {loading ? 'Saving…' : 'Continue as Guest'}
              </button>
            </div>
          </form>
        )}

        {/* View 4: Log In */}
        {view === 'login' && !isPermanent && (
          <form onSubmit={handleLoginSubmit} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="pc-login-email-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Email Address
              </label>
              <input
                id="pc-login-email-input"
                data-testid="login-email-input"
                type="text"
                autoComplete="username"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="you@example.com"
                required
                autoFocus
                className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="pc-login-password-input"
                  className="text-xs font-semibold text-[var(--pc-text-muted)]"
                >
                  Password
                </label>
                <button
                  type="button"
                  data-testid="forgot-password-link"
                  onClick={() => {
                    clearError();
                    setForgotEmail(loginIdentifier);
                    setView('forgot');
                  }}
                  className="text-[11px] font-semibold text-[#8B5CF6] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  id="pc-login-password-input"
                  data-testid="login-password-input"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] py-2 pl-3 pr-10 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
                />
                <button
                  type="button"
                  data-testid="toggle-login-password"
                  onClick={() => setShowLoginPassword((s) => !s)}
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
                >
                  {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  clearError();
                  setView('register');
                }}
                className="text-xs font-semibold text-[#8B5CF6] hover:underline"
              >
                Create account instead
              </button>
              <button
                type="submit"
                data-testid="submit-email-login-btn"
                disabled={loading || !loginIdentifier.trim() || !loginPassword}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <Mail className="h-3.5 w-3.5" />
                {loading ? 'Signing in…' : 'Log In'}
              </button>
            </div>
          </form>
        )}

        {/* View 5: Create Permanent Account */}
        {view === 'register' && !isPermanent && (
          <form onSubmit={handleRegisterSubmit} className="mt-4 space-y-3.5">
            <p className="text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
              {profile?.is_guest
                ? 'Your current guest matches, rating, and achievements will transfer to this permanent account. Your email stays private.'
                : 'Only your display name and rating appear on Rankings — your email stays completely private.'}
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
                className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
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
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
              />
            </div>

            <div>
              <label
                htmlFor="pc-reg-password-input"
                className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Password (8+ characters)
              </label>
              <div className="relative">
                <input
                  id="pc-reg-password-input"
                  data-testid="register-password-input"
                  type={showRegisterPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  minLength={8}
                  required
                  className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] py-2 pl-3 pr-10 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
                />
                <button
                  type="button"
                  data-testid="toggle-register-password"
                  onClick={() => setShowRegisterPassword((s) => !s)}
                  aria-label={showRegisterPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
                >
                  {showRegisterPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  clearError();
                  setView('login');
                }}
                className="text-xs font-semibold text-[#8B5CF6] hover:underline"
              >
                Already have an account?
              </button>
              <button
                type="submit"
                data-testid="submit-email-register-btn"
                disabled={
                  loading ||
                  displayName.trim().length < 2 ||
                  !email.includes('@') ||
                  password.length < 8
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {loading ? 'Creating…' : 'Create Account'}
              </button>
            </div>
          </form>
        )}

        {/* View 6: Password Recovery */}
        {view === 'forgot' && !isPermanent && (
          <div className="mt-4 space-y-3.5">
            <form onSubmit={handleForgotSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="pc-forgot-email-input"
                  className="mb-1 block text-xs font-semibold text-[var(--pc-text-muted)]"
                >
                  Email Address
                </label>
                <input
                  id="pc-forgot-email-input"
                  type="text"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm font-medium text-[var(--pc-text)] outline-none transition focus:border-[#8B5CF6]"
                />
              </div>

              <button
                type="submit"
                disabled={forgotBusy || !forgotEmail.trim()}
                className="w-full rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                {forgotBusy ? 'Sending…' : 'Send Reset Instructions'}
              </button>
            </form>

            {forgotMessage && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {forgotMessage}
              </div>
            )}

            {resetToken && (
              <form onSubmit={handleConfirmReset} className="space-y-2.5 border-t border-[var(--pc-border)] pt-3">
                <div className="text-[11px] font-semibold text-[var(--pc-text-muted)]">
                  Enter your new password to complete recovery:
                </div>
                <div className="relative">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="New password (8+ characters)"
                    minLength={8}
                    required
                    className="w-full rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] py-2 pl-3 pr-10 text-sm text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((s) => !s)}
                    aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--pc-text-muted)]"
                  >
                    {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={forgotBusy || resetNewPassword.length < 8}
                  className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {forgotBusy ? 'Updating…' : 'Set New Password'}
                </button>
              </form>
            )}

            {forgotError && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {forgotError}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
