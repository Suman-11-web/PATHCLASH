import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Home,
  LogIn,
  LogOut,
  Megaphone,
  Moon,
  Palette,
  Puzzle,
  RefreshCw,
  Shield,
  Sun,
  Swords,
  Trophy,
  UserRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BrandLogo } from './components/BrandLogo';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { MatchPage } from './pages/MatchPage';
import { OnlineMatchPage } from './pages/OnlineMatchPage';
import { RoomWaitingPage } from './pages/RoomWaitingPage';
import { api, type PublicStatusDTO } from './services/api';
import { useAuthStore } from './stores/useAuthStore';
import { useGameStore } from './stores/useGameStore';
import { useOnlineStore } from './stores/useOnlineStore';
import { usePwaStore } from './stores/usePwaStore';
import { useSettingsStore } from './stores/useSettingsStore';

// Lazy-loaded secondary views to keep initial JS bundle fast & compact
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const PuzzlesPage = lazy(() =>
  import('./pages/PuzzlesPage').then((m) => ({ default: m.PuzzlesPage }))
);
const ReplayStudioPage = lazy(() =>
  import('./pages/ReplayStudioPage').then((m) => ({ default: m.ReplayStudioPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const TournamentsPage = lazy(() =>
  import('./pages/TournamentsPage').then((m) => ({ default: m.TournamentsPage }))
);
const TutorialPage = lazy(() =>
  import('./pages/TutorialPage').then((m) => ({ default: m.TutorialPage }))
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

type ActiveView =
  | 'lobby'
  | 'match'
  | 'online_match'
  | 'room'
  | 'tournaments'
  | 'puzzles'
  | 'leaderboard'
  | 'profile'
  | 'replay'
  | 'tutorial'
  | 'settings'
  | 'admin';

export const App: React.FC = () => {
  const [view, setView] = useState<ActiveView>('lobby');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [selectedProfileUsername, setSelectedProfileUsername] = useState<string | null>(null);
  const [selectedReplayMatchId, setSelectedReplayMatchId] = useState<string | null>(null);
  const [publicStatus, setPublicStatus] = useState<PublicStatusDTO | null>(null);

  const { uiTheme, toggleUITheme, reducedMotion, highContrast } = useSettingsStore();
  const { profile, refreshProfile, logout } = useAuthStore();
  const { isOnline, updateAvailable, initPwa, applyUpdate } = usePwaStore();
  const startMatch = useGameStore((s) => s.startMatch);
  const gamePly = useGameStore((s) => s.game.ply);
  const { match: onlineMatch, loadMatch, joinRoomByCode } = useOnlineStore();

  const isAdmin = Boolean(profile?.is_staff || profile?.is_superuser);

  useEffect(() => {
    initPwa();
  }, [initPwa]);

  useEffect(() => {
    if (!isOnline) return;
    api
      .publicStatus()
      .then((st) => setPublicStatus(st))
      .catch(() => {});
  }, [isOnline]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', uiTheme === 'dark');
    root.classList.toggle('light', uiTheme === 'light');
    root.classList.toggle('reduced-motion', reducedMotion);
    root.classList.toggle('high-contrast', highContrast);
  }, [uiTheme, reducedMotion, highContrast]);

  useEffect(() => {
    void refreshProfile();
    const params = new URLSearchParams(window.location.search);
    const matchId = params.get('match');
    const joinCode = params.get('join');
    const replayId = params.get('replay');

    if (replayId) {
      setSelectedReplayMatchId(replayId);
      setView('replay');
    } else if (matchId) {
      void loadMatch(matchId).then((ok) => {
        if (ok) setView('online_match');
      });
    } else if (joinCode) {
      void joinRoomByCode(joinCode).then((room) => {
        if (room) setView('room');
      });
    }
  }, [refreshProfile, loadMatch, joinRoomByCode]);

  const openAuth = (tab: 'login' | 'register' = 'login') => {
    setAuthTab(tab);
    setAuthModalOpen(true);
  };

  const openProfile = (username: string | null = null) => {
    setSelectedProfileUsername(username);
    setView('profile');
  };

  const openReplay = (matchId: string) => {
    setSelectedReplayMatchId(matchId);
    setView('replay');
  };

  const navItems: Array<{ id: ActiveView; label: string; testId: string; icon: React.ReactNode }> = [
    { id: 'lobby', label: 'Play', testId: 'nav-play', icon: <Home className="h-4 w-4" /> },
    { id: 'tournaments', label: 'Tournaments', testId: 'nav-tournaments', icon: <Award className="h-4 w-4" /> },
    { id: 'puzzles', label: 'Puzzles', testId: 'nav-puzzles', icon: <Puzzle className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Rankings', testId: 'nav-rankings', icon: <Trophy className="h-4 w-4" /> },
    { id: 'profile', label: 'Profile', testId: 'nav-profile', icon: <UserRound className="h-4 w-4" /> },
    {
      id: onlineMatch ? 'online_match' : 'match',
      label: onlineMatch ? 'Live Match' : gamePly > 0 ? 'Active Match' : 'Arena',
      testId: 'nav-arena',
      icon: <Swords className="h-4 w-4" />,
    },
    { id: 'tutorial', label: 'How to Play', testId: 'nav-tutorial', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'settings', label: 'Board Studio', testId: 'nav-settings', icon: <Palette className="h-4 w-4" /> },
    ...(isAdmin
      ? [{ id: 'admin' as ActiveView, label: 'Super Admin', testId: 'nav-admin', icon: <Shield className="h-4 w-4" /> }]
      : []),
  ];

  const mobileNavItems: Array<{ id: ActiveView; label: string; icon: React.ReactNode }> = [
    { id: 'lobby', label: 'Play', icon: <Home className="h-4 w-4" /> },
    { id: 'tournaments', label: 'Tourneys', icon: <Award className="h-4 w-4" /> },
    { id: 'puzzles', label: 'Puzzles', icon: <Puzzle className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Rankings', icon: <Trophy className="h-4 w-4" /> },
    { id: 'settings', label: 'Studio', icon: <Palette className="h-4 w-4" /> },
  ];

  const isInMatchView = view === 'match' || view === 'online_match';

  return (
    <div className="flex min-h-screen w-full bg-[var(--pc-bg)] text-[var(--pc-text)]">
      {/* Desktop Compact Left Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col justify-between border-r border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 lg:flex">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setView('lobby')}
            className="block w-full text-left focus:outline-none"
          >
            <BrandLogo showTagline />
          </button>

          <nav className="space-y-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.label}
                  type="button"
                  data-testid={item.testId}
                  onClick={() => {
                    if (item.id === 'profile') openProfile(null);
                    else setView(item.id);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-[#8B5CF6]/15 text-[var(--pc-text)] ring-1 ring-[#8B5CF6]/40'
                      : 'text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  <span className={active ? 'text-[#8B5CF6]' : ''}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 border-t border-[var(--pc-border)] pt-4">
          {profile ? (
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 p-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openProfile(profile.username)}
                  className="flex min-w-0 items-center gap-2 text-left"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: profile.avatar_color }}
                  >
                    <UserRound className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                      {profile.display_name}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                      {profile.is_guest ? 'Guest' : `Elo ${profile.elo_rating}`} · {profile.wins}W-{profile.losses}L
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  title="Sign out"
                  className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-red-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
              {profile.is_guest && (
                <button
                  type="button"
                  onClick={() => openAuth('register')}
                  className="mt-2 w-full rounded-lg bg-[#8B5CF6]/20 py-1.5 text-[11px] font-bold text-[#A78BFA] hover:bg-[#8B5CF6]/30"
                >
                  Upgrade to Ranked Account
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="sidebar-signin-btn"
                onClick={() => openAuth('login')}
                className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-bold text-[var(--pc-text)]"
              >
                <LogIn className="h-3.5 w-3.5" /> Sign In
              </button>
              <button
                type="button"
                data-testid="sidebar-signup-btn"
                onClick={() => openAuth('register')}
                className="rounded-xl bg-[#8B5CF6] py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                Sign Up
              </button>
            </div>
          )}

          <div
            data-testid="network-status-badge"
            className={`flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] font-semibold ${
              isOnline
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          </div>

          <button
            type="button"
            onClick={toggleUITheme}
            className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3 py-2 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
          >
            <span>{uiTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            {uiTheme === 'dark' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        {!isInMatchView && (
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-4 py-3 backdrop-blur lg:hidden">
            <button type="button" onClick={() => setView('lobby')}>
              <BrandLogo compact={false} />
            </button>
            <div className="flex items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  aria-label="Super Admin"
                  className="rounded-lg border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 p-2 text-[#C4B5FD]"
                >
                  <Shield className="h-4 w-4" />
                </button>
              )}
              {profile ? (
                <button
                  type="button"
                  onClick={() => openProfile(profile.username)}
                  className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-1.5 text-xs font-bold text-[var(--pc-text)]"
                >
                  {profile.display_name}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openAuth('login')}
                  className="rounded-lg bg-[#8B5CF6] px-3 py-1.5 text-xs font-bold text-white"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={toggleUITheme}
                aria-label="Toggle theme"
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text-muted)]"
              >
                {uiTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>
        )}

        {publicStatus?.maintenance_mode && (
          <div className="flex items-center gap-2 border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{publicStatus.maintenance_message || 'Scheduled maintenance in progress.'}</span>
          </div>
        )}

        {publicStatus && publicStatus.announcements.length > 0 && !isInMatchView && (
          <div className="flex items-center gap-2 border-b border-[#22D3EE]/30 bg-[#22D3EE]/10 px-4 py-2 text-xs text-[#CFFAFE]">
            <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#22D3EE]" />
            <span className="font-bold">{publicStatus.announcements[0].title}:</span>
            <span className="truncate">{publicStatus.announcements[0].body}</span>
          </div>
        )}

        {updateAvailable && (
          <div className="flex items-center justify-between gap-3 border-b border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-4 py-2 text-xs font-semibold text-[#E9D5FF]">
            <span>A new version of PathClash is ready.</span>
            <button
              type="button"
              onClick={applyUpdate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-bold text-white hover:bg-[#7C3AED]"
            >
              <RefreshCw className="h-3 w-3" /> Reload Now
            </button>
          </div>
        )}

        <main className="flex-1">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-16 text-xs text-[var(--pc-text-muted)]">
                Loading view…
              </div>
            }
          >
            {view === 'lobby' && (
              <LobbyPage
                onEnterOfflineMatch={() => setView('match')}
                onEnterOnlineMatch={() => setView('online_match')}
                onEnterRoom={() => setView('room')}
                onOpenTutorial={() => setView('tutorial')}
                onOpenSettings={() => setView('settings')}
                onOpenAuth={openAuth}
                onOpenPuzzles={() => setView('puzzles')}
                onOpenLeaderboard={() => setView('leaderboard')}
                onOpenTournaments={() => setView('tournaments')}
                onOpenProfile={openProfile}
                onOpenReplay={openReplay}
              />
            )}
            {view === 'tournaments' && (
              <TournamentsPage
                onOpenMatch={(matchId) => {
                  void loadMatch(matchId).then((ok) => {
                    if (ok) setView('online_match');
                  });
                }}
                onOpenReplay={openReplay}
                onOpenProfile={openProfile}
              />
            )}
            {view === 'room' && (
              <RoomWaitingPage
                onMatchStarted={() => setView('online_match')}
                onLeave={() => setView('lobby')}
              />
            )}
            {view === 'online_match' && (
              <OnlineMatchPage
                onBackToLobby={() => setView('lobby')}
                onOpenSettings={() => setView('settings')}
                onOpenReplay={openReplay}
              />
            )}
            {view === 'match' && (
              <MatchPage
                onBackToLobby={() => setView('lobby')}
                onOpenSettings={() => setView('settings')}
              />
            )}
            {view === 'puzzles' && <PuzzlesPage />}
            {view === 'leaderboard' && (
              <LeaderboardPage onSelectPlayer={(uname) => openProfile(uname)} />
            )}
            {view === 'profile' && (
              <ProfilePage
                username={selectedProfileUsername}
                onOpenReplay={openReplay}
                onOpenAuth={openAuth}
              />
            )}
            {view === 'replay' && (
              <ReplayStudioPage
                matchId={selectedReplayMatchId}
                onBack={() => setView('lobby')}
                onOpenProfile={(uname) => openProfile(uname)}
              />
            )}
            {view === 'tutorial' && (
              <TutorialPage
                onBack={() => setView('lobby')}
                onStartComputerMatch={() => {
                  startMatch({ mode: 'computer', aiDifficulty: 'beginner' });
                  setView('match');
                }}
              />
            )}
            {view === 'settings' && <SettingsPage />}
            {view === 'admin' && <AdminDashboardPage onOpenReplay={openReplay} />}
          </Suspense>
        </main>

        {/* Mobile Bottom Navigation Bar */}
        {!isInMatchView && (
          <nav
            aria-label="Mobile navigation"
            className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-1.5 py-1.5 backdrop-blur lg:hidden"
          >
            {mobileNavItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (item.id === 'profile') openProfile(null);
                    else setView(item.id);
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                    active ? 'text-[#8B5CF6]' : 'text-[var(--pc-text-muted)]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      <AuthModal
        open={authModalOpen}
        initialTab={authTab}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
};

export default App;
