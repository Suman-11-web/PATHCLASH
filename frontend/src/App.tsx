import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Home,
  Megaphone,
  Menu,
  Moon,
  Palette,
  Pencil,
  Puzzle,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  Swords,
  Trophy,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { Footer, type FooterNavTarget } from './components/Footer';
import { PlayerNameModal } from './components/PlayerNameModal';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { MatchPage } from './pages/MatchPage';
import { OnlineMatchPage } from './pages/OnlineMatchPage';
import { RoomWaitingPage } from './pages/RoomWaitingPage';
import type { InfoPageSlug } from './pages/InfoPage';
import { api, type PublicStatusDTO } from './services/api';
import { useAuthStore } from './stores/useAuthStore';
import { useGameStore } from './stores/useGameStore';
import { useOnlineStore } from './stores/useOnlineStore';
import { usePwaStore } from './stores/usePwaStore';
import { useSettingsStore } from './stores/useSettingsStore';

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
const InfoPage = lazy(() =>
  import('./pages/InfoPage').then((m) => ({ default: m.InfoPage }))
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
  | 'studio'
  | 'settings'
  | 'info'
  | 'admin';

export const App: React.FC = () => {
  const [view, setView] = useState<ActiveView>('lobby');
  const [infoSlug, setInfoSlug] = useState<InfoPageSlug>('rules');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [selectedProfileUsername, setSelectedProfileUsername] = useState<string | null>(null);
  const [selectedReplayMatchId, setSelectedReplayMatchId] = useState<string | null>(null);
  const [publicStatus, setPublicStatus] = useState<PublicStatusDTO | null>(null);
  const [serverHealthy, setServerHealthy] = useState<boolean | null>(null);

  const { uiTheme, toggleUITheme, reducedMotion, highContrast } = useSettingsStore();
  const { profile, refreshProfile } = useAuthStore();
  const { isOnline, updateAvailable, initPwa, applyUpdate } = usePwaStore();
  const startMatch = useGameStore((s) => s.startMatch);
  const gamePly = useGameStore((s) => s.game.ply);
  const { match: onlineMatch, loadMatch, joinRoomByCode } = useOnlineStore();

  const isAdmin = Boolean(profile?.is_staff || profile?.is_superuser);

  useEffect(() => {
    initPwa();
  }, [initPwa]);

  useEffect(() => {
    if (!isOnline) {
      setServerHealthy(false);
      return;
    }
    api
      .publicStatus()
      .then((st) => {
        setPublicStatus(st);
        setServerHealthy(true);
      })
      .catch(() => {
        setServerHealthy(false);
      });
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

  const openProfile = (username: string | null = null) => {
    setSelectedProfileUsername(username);
    setView('profile');
    setMobileMoreOpen(false);
  };

  const openReplay = (matchId: string) => {
    setSelectedReplayMatchId(matchId);
    setView('replay');
    setMobileMoreOpen(false);
  };

  const openInfo = (slug: InfoPageSlug) => {
    setInfoSlug(slug);
    setView('info');
    setMobileMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFooterNavigate = (target: FooterNavTarget) => {
    switch (target) {
      case 'quick_play':
      case 'ranked':
      case 'four_player':
        setView('lobby');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'computer':
        startMatch({ mode: 'computer', aiDifficulty: 'casual' });
        setView('match');
        break;
      case 'tournaments':
        setView('tournaments');
        break;
      case 'tutorial':
        setView('tutorial');
        break;
      case 'puzzles':
        setView('puzzles');
        break;
      case 'rules':
      case 'faq':
      case 'changelog':
      case 'privacy':
      case 'terms':
      case 'fair-play':
      case 'contact':
      case 'report':
        openInfo(target);
        break;
    }
  };

  const navItems: Array<{ id: ActiveView; label: string; testId: string; icon: React.ReactNode }> = [
    { id: 'lobby', label: 'Play', testId: 'nav-play', icon: <Home className="h-4 w-4" /> },
    { id: 'tournaments', label: 'Tournaments', testId: 'nav-tournaments', icon: <Award className="h-4 w-4" /> },
    { id: 'puzzles', label: 'Puzzles', testId: 'nav-puzzles', icon: <Puzzle className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Rankings', testId: 'nav-rankings', icon: <Trophy className="h-4 w-4" /> },
    { id: 'profile', label: 'Profile', testId: 'nav-profile', icon: <UserRound className="h-4 w-4" /> },
    {
      id: onlineMatch ? 'online_match' : 'match',
      label: onlineMatch ? 'Active Match' : gamePly > 0 ? 'Active Match' : 'Arena',
      testId: 'nav-arena',
      icon: <Swords className="h-4 w-4" />,
    },
    { id: 'tutorial', label: 'How to Play', testId: 'nav-tutorial', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'studio', label: 'Board Studio', testId: 'nav-settings', icon: <Palette className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', testId: 'nav-preferences', icon: <Settings className="h-4 w-4" /> },
    ...(isAdmin
      ? [{ id: 'admin' as ActiveView, label: 'Super Admin', testId: 'nav-admin', icon: <Shield className="h-4 w-4" /> }]
      : []),
  ];

  const mobileNavItems: Array<{ id: ActiveView | 'more'; label: string; icon: React.ReactNode }> = [
    { id: 'lobby', label: 'Play', icon: <Home className="h-4 w-4" /> },
    { id: 'tournaments', label: 'Tourneys', icon: <Award className="h-4 w-4" /> },
    { id: 'puzzles', label: 'Puzzles', icon: <Puzzle className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Rankings', icon: <Trophy className="h-4 w-4" /> },
    { id: 'more', label: 'More', icon: <Menu className="h-4 w-4" /> },
  ];

  const isInMatchView = view === 'match' || view === 'online_match';

  return (
    <div className="flex min-h-screen w-full bg-[var(--pc-bg)] text-[var(--pc-text)]">
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        data-testid="desktop-sidebar"
        className={`sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-[var(--pc-border)] bg-[var(--pc-surface)] transition-[width] duration-200 lg:flex ${
          sidebarCollapsed ? 'w-[68px] px-2.5 py-4' : 'w-56 p-3.5'
        }`}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={() => setView('lobby')}
              className="min-w-0 text-left focus:outline-none"
              title="PathClash Lobby"
            >
              <BrandLogo compact={sidebarCollapsed} showTagline={!sidebarCollapsed} />
            </button>
            <button
              type="button"
              data-testid="sidebar-collapse-btn"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <nav className="space-y-0.5" aria-label="Main navigation">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.testId}
                  type="button"
                  data-testid={item.testId}
                  title={sidebarCollapsed ? item.label : undefined}
                  onClick={() => {
                    if (item.id === 'profile') openProfile(null);
                    else setView(item.id);
                  }}
                  className={`flex w-full items-center rounded-lg px-2.5 py-2 text-[13px] font-semibold transition ${
                    sidebarCollapsed ? 'justify-center' : 'gap-2.5'
                  } ${
                    active
                      ? 'bg-[#8B5CF6]/15 text-[var(--pc-text)] ring-1 ring-[#8B5CF6]/35'
                      : 'text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  <span className={active ? 'text-[#8B5CF6]' : ''}>{item.icon}</span>
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Name-Only Identity + Status + Theme */}
        <div className="space-y-2 border-t border-[var(--pc-border)] pt-3">
          <button
            type="button"
            data-testid="sidebar-identity-btn"
            onClick={() => setNameModalOpen(true)}
            title={profile ? `${profile.display_name} — Edit name` : 'Set Player Name'}
            className={`flex w-full items-center rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/70 p-2 text-left transition hover:border-[#8B5CF6]/50 ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
              >
                {(profile?.display_name || 'P').slice(0, 1).toUpperCase()}
              </span>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                    {profile?.display_name ?? 'Set Player Name'}
                  </div>
                  <div className="text-[10px] text-[var(--pc-text-muted)]">
                    {profile ? 'Click to rename' : 'Tap to choose name'}
                  </div>
                </div>
              )}
            </div>
            {!sidebarCollapsed && <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--pc-text-muted)]" />}
          </button>

          <div
            data-testid="network-status-badge"
            title={isOnline ? 'Online' : 'Offline Mode'}
            className={`flex items-center rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
              sidebarCollapsed ? 'justify-center' : 'justify-between'
            } ${
              isOnline
                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
            }`}
          >
            {!sidebarCollapsed && <span>{isOnline ? 'Online' : 'Offline Mode'}</span>}
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          </div>

          <button
            type="button"
            onClick={toggleUITheme}
            title={uiTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className={`flex w-full items-center rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-2.5 py-1.5 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)] ${
              sidebarCollapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            {!sidebarCollapsed && <span>{uiTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>}
            {uiTheme === 'dark' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header */}
        {!isInMatchView && (
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-3.5 py-2.5 backdrop-blur lg:hidden">
            <button type="button" onClick={() => setView('lobby')}>
              <BrandLogo compact={false} />
            </button>
            <div className="flex items-center gap-1.5">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  aria-label="Super Admin"
                  className="rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 p-1.5 text-[#C4B5FD]"
                >
                  <Shield className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                data-testid="mobile-identity-btn"
                onClick={() => setNameModalOpen(true)}
                className="inline-flex max-w-[130px] items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-1.5 text-xs font-bold text-[var(--pc-text)]"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
                />
                <span className="truncate">{profile?.display_name ?? 'Set Name'}</span>
              </button>
              <button
                type="button"
                onClick={toggleUITheme}
                aria-label="Toggle theme"
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-1.5 text-[var(--pc-text-muted)]"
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
                onOpenSettings={() => setView('studio')}
                onOpenNameModal={() => setNameModalOpen(true)}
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
                onOpenSettings={() => setView('studio')}
                onOpenReplay={openReplay}
              />
            )}
            {view === 'match' && (
              <MatchPage
                onBackToLobby={() => setView('lobby')}
                onOpenSettings={() => setView('studio')}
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
                onOpenNameModal={() => setNameModalOpen(true)}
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
            {(view === 'studio' || view === 'settings') && (
              <SettingsPage
                initialSection={view === 'settings' ? 'preferences' : 'studio'}
                onLaunchCustomMatch={() => setView('match')}
              />
            )}
            {view === 'info' && (
              <InfoPage
                slug={infoSlug}
                onBack={() => setView('lobby')}
                onNavigate={openInfo}
              />
            )}
            {view === 'admin' && <AdminDashboardPage onOpenReplay={openReplay} />}
          </Suspense>
        </main>

        {!isInMatchView && (
          <Footer serverHealthy={serverHealthy} onNavigate={handleFooterNavigate} />
        )}

        {/* Mobile Bottom Navigation Bar */}
        {!isInMatchView && (
          <nav
            aria-label="Mobile navigation"
            className="pb-safe fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-1.5 pt-1.5 backdrop-blur lg:hidden"
          >
            {mobileNavItems.map((item) => {
              const active =
                item.id === 'more'
                  ? mobileMoreOpen || ['profile', 'tutorial', 'studio', 'settings', 'info'].includes(view)
                  : view === item.id;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (item.id === 'more') {
                      setMobileMoreOpen((v) => !v);
                    } else {
                      setMobileMoreOpen(false);
                      setView(item.id);
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition ${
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

      {/* Mobile More Drawer */}
      {mobileMoreOpen && !isInMatchView && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="pb-safe w-full rounded-t-2xl border-t border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                More Destinations
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-lg p-1 text-[var(--pc-text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Profile', icon: <UserRound className="h-4 w-4" />, action: () => openProfile(null) },
                { label: onlineMatch ? 'Active Match' : 'Arena', icon: <Swords className="h-4 w-4" />, action: () => { setView(onlineMatch ? 'online_match' : 'match'); setMobileMoreOpen(false); } },
                { label: 'Board Studio', icon: <Palette className="h-4 w-4" />, action: () => { setView('studio'); setMobileMoreOpen(false); } },
                { label: 'Settings', icon: <Settings className="h-4 w-4" />, action: () => { setView('settings'); setMobileMoreOpen(false); } },
                { label: 'How to Play', icon: <BookOpen className="h-4 w-4" />, action: () => { setView('tutorial'); setMobileMoreOpen(false); } },
                { label: 'Game Rules', icon: <BookOpen className="h-4 w-4" />, action: () => openInfo('rules') },
              ].map((entry) => (
                <button
                  key={entry.label}
                  type="button"
                  onClick={entry.action}
                  className="flex items-center gap-2.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
                >
                  <span className="text-[#8B5CF6]">{entry.icon}</span>
                  <span>{entry.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <PlayerNameModal open={nameModalOpen} onClose={() => setNameModalOpen(false)} />
    </div>
  );
};

export default App;
