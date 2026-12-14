import React, { Suspense, lazy, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Home,
  Megaphone,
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
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { Footer, type FooterNavTarget } from './components/Footer';
import { MobileFloatingNav, type MobileNavTarget } from './components/MobileFloatingNav';
import { PlayerNameModal } from './components/PlayerNameModal';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LobbyPage } from './pages/LobbyPage';
import { MatchPage } from './pages/MatchPage';
import type { InfoPageSlug } from './pages/InfoPage';
import type { ProfileSectionTarget } from './pages/ProfilePage';
import { usePageSeo } from './seo/usePageSeo';
import type { PublicSeoSlug } from './seo/seoConfig';
import { api, type PublicStatusDTO, type ReplayBundleDTO } from './services/api';
import { useAuthStore } from './stores/useAuthStore';
import { useGameStore } from './stores/useGameStore';
import { useOnlineStore } from './stores/useOnlineStore';
import { usePwaStore } from './stores/usePwaStore';
import { useSettingsStore } from './stores/useSettingsStore';

const OnlineMatchPage = lazy(() =>
  import('./pages/OnlineMatchPage').then((m) => ({ default: m.OnlineMatchPage }))
);
const RoomWaitingPage = lazy(() =>
  import('./pages/RoomWaitingPage').then((m) => ({ default: m.RoomWaitingPage }))
);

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

const INFO_PATH_SLUGS = new Set<InfoPageSlug>([
  'about',
  'rules',
  'faq',
  'changelog',
  'privacy',
  'terms',
  'fair-play',
  'contact',
  'report',
]);

function parseRouteFromPathname(pathname: string): {
  view: ActiveView;
  infoSlug?: InfoPageSlug;
  lobbySeoSlug?: PublicSeoSlug;
} {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/index.html') return { view: 'lobby', lobbySeoSlug: 'home' };
  if (clean === '/how-to-play') return { view: 'tutorial' };
  if (clean === '/play-vs-pathbot') return { view: 'lobby', lobbySeoSlug: 'play-vs-pathbot' };
  if (clean === '/four-player-arena') return { view: 'lobby', lobbySeoSlug: 'four-player-arena' };
  if (clean === '/puzzles') return { view: 'puzzles' };
  if (clean === '/rankings') return { view: 'leaderboard' };
  if (clean === '/tournaments') return { view: 'tournaments' };
  const candidate = clean.slice(1) as InfoPageSlug;
  if (INFO_PATH_SLUGS.has(candidate)) {
    return { view: 'info', infoSlug: candidate };
  }
  return { view: 'lobby', lobbySeoSlug: 'home' };
}

function getPublicPathForState(
  view: ActiveView,
  infoSlug: InfoPageSlug,
  lobbySeoSlug: PublicSeoSlug
): string | null {
  switch (view) {
    case 'lobby':
      if (lobbySeoSlug === 'play-vs-pathbot') return '/play-vs-pathbot';
      if (lobbySeoSlug === 'four-player-arena') return '/four-player-arena';
      return '/';
    case 'tutorial':
      return '/how-to-play';
    case 'puzzles':
      return '/puzzles';
    case 'leaderboard':
      return '/rankings';
    case 'tournaments':
      return '/tournaments';
    case 'info':
      return `/${infoSlug}`;
    default:
      return null;
  }
}

export const App: React.FC = () => {
  const initialRoute = parseRouteFromPathname(
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [view, setView] = useState<ActiveView>(initialRoute.view);
  const [infoSlug, setInfoSlug] = useState<InfoPageSlug>(initialRoute.infoSlug ?? 'rules');
  const [lobbySeoSlug, setLobbySeoSlug] = useState<PublicSeoSlug>(
    initialRoute.lobbySeoSlug ?? 'home'
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [nameModalOpen, setNameModalOpen] = useState(false);
  const [selectedProfileUsername, setSelectedProfileUsername] = useState<string | null>(null);
  const [profileSection, setProfileSection] = useState<ProfileSectionTarget>('overview');
  const [selectedReplayMatchId, setSelectedReplayMatchId] = useState<string | null>(null);
  const [selectedLocalReplay, setSelectedLocalReplay] = useState<ReplayBundleDTO | null>(null);
  const [replayAutoAnalyze, setReplayAutoAnalyze] = useState<boolean>(true);
  const [publicStatus, setPublicStatus] = useState<PublicStatusDTO | null>(null);
  const [serverHealthy, setServerHealthy] = useState<boolean | null>(null);

  const uiTheme = useSettingsStore((s) => s.uiTheme);
  const toggleUITheme = useSettingsStore((s) => s.toggleUITheme);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const highContrast = useSettingsStore((s) => s.highContrast);
  const profile = useAuthStore((s) => s.profile);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const isOnline = usePwaStore((s) => s.isOnline);
  const updateAvailable = usePwaStore((s) => s.updateAvailable);
  const initPwa = usePwaStore((s) => s.initPwa);
  const applyUpdate = usePwaStore((s) => s.applyUpdate);
  const startMatch = useGameStore((s) => s.startMatch);
  const startCustomState = useGameStore((s) => s.startCustomState);
  const gamePly = useGameStore((s) => s.game.ply);
  const hasOnlineMatch = useOnlineStore((s) => Boolean(s.match));
  const hasActiveOnlineMatch = useOnlineStore((s) => Boolean(s.match && s.match.status === 'playing'));
  const queueTicket = useOnlineStore((s) => s.ticket);
  const loadMatch = useOnlineStore((s) => s.loadMatch);
  const joinRoomByCode = useOnlineStore((s) => s.joinRoomByCode);
  const startQueue = useOnlineStore((s) => s.startQueue);
  const pollQueue = useOnlineStore((s) => s.pollQueue);
  const cancelQueue = useOnlineStore((s) => s.cancelQueue);
  const createPrivateRoom = useOnlineStore((s) => s.createPrivateRoom);
  const checkActiveSession = useOnlineStore((s) => s.checkActiveSession);

  const isAdmin = Boolean(profile?.is_staff || profile?.is_superuser);

  useEffect(() => {
    initPwa();
  }, [initPwa]);

  useEffect(() => {
    if (!isOnline) {
      setServerHealthy(false);
      return;
    }
    Promise.allSettled([api.health(), api.publicStatus()]).then(([healthRes, statusRes]) => {
      if (statusRes.status === 'fulfilled') {
        setPublicStatus(statusRes.value);
      }
      if (healthRes.status === 'fulfilled' && healthRes.value.status === 'ok') {
        setServerHealthy(true);
      } else if (statusRes.status === 'fulfilled') {
        setServerHealthy(true);
      } else {
        setServerHealthy(false);
      }
    });
  }, [isOnline]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', uiTheme === 'dark');
    root.classList.toggle('light', uiTheme === 'light');
    root.classList.toggle('reduced-motion', reducedMotion);
    root.classList.toggle('high-contrast', highContrast);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', uiTheme === 'dark' ? '#090D16' : '#F3F6FB');
    }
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
    } else {
      void checkActiveSession().then((session) => {
        if (session.matchId) setView('online_match');
        else if (session.roomCode) setView('room');
      });
    }
  }, [refreshProfile, loadMatch, joinRoomByCode, checkActiveSession]);

  // Global matchmaking queue poller so pairing transitions into the live match from ANY view
  useEffect(() => {
    if (!queueTicket || queueTicket.status !== 'searching') return;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      void pollQueue().then((matchedId) => {
        if (matchedId) setView('online_match');
      });
    };
    const id = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [queueTicket, pollQueue]);

  // Determine active public SEO slug (null for private/app-only views -> noindex, nofollow)
  const activeSeoSlug: PublicSeoSlug | null = (() => {
    if (view === 'lobby') return lobbySeoSlug;
    if (view === 'tutorial') return 'how-to-play';
    if (view === 'puzzles') return 'puzzles';
    if (view === 'leaderboard') return 'rankings';
    if (view === 'tournaments') return 'tournaments';
    if (view === 'info' && infoSlug !== 'report') return infoSlug;
    return null;
  })();

  const privateTitle = (() => {
    switch (view) {
      case 'match':
      case 'online_match':
        return 'Active Match | PathClash';
      case 'room':
        return 'Private Room | PathClash';
      case 'replay':
        return 'Replay Studio | PathClash';
      case 'profile':
        return 'Player Profile | PathClash';
      case 'studio':
        return 'Board Studio | PathClash';
      case 'settings':
        return 'Settings | PathClash';
      case 'admin':
        return 'Super Admin | PathClash';
      case 'info':
        return 'Report a Problem | PathClash';
      default:
        return 'PathClash';
    }
  })();

  usePageSeo({ publicSlug: activeSeoSlug, privateTitle });

  // Keep browser URL synced with crawlable public routes & handle back/forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.search) return;
    const nextPath = getPublicPathForState(view, infoSlug, lobbySeoSlug);
    if (nextPath && window.location.pathname !== nextPath) {
      window.history.pushState({ view, infoSlug, lobbySeoSlug }, '', nextPath);
    }
  }, [view, infoSlug, lobbySeoSlug]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRouteFromPathname(window.location.pathname);
      setView(parsed.view);
      if (parsed.infoSlug) setInfoSlug(parsed.infoSlug);
      if (parsed.lobbySeoSlug) setLobbySeoSlug(parsed.lobbySeoSlug);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global scroll-to-top whenever the active page/view or info page changes
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [view, infoSlug]);

  const openProfile = (username: string | null = null, section: ProfileSectionTarget = 'overview') => {
    setSelectedProfileUsername(username);
    setProfileSection(section);
    setView('profile');
  };

  const openReplay = (matchId: string, autoAnalyze = true) => {
    setSelectedLocalReplay(null);
    setSelectedReplayMatchId(matchId);
    setReplayAutoAnalyze(autoAnalyze);
    setView('replay');
  };

  const openLocalReplay = (bundle: ReplayBundleDTO, autoAnalyze = true) => {
    setSelectedReplayMatchId(null);
    setSelectedLocalReplay(bundle);
    setReplayAutoAnalyze(autoAnalyze);
    setView('replay');
  };

  const openInfo = (slug: InfoPageSlug) => {
    setInfoSlug(slug);
    setView('info');
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const handleMobileNav = (target: MobileNavTarget) => {
    if (target === 'lobby') setLobbySeoSlug('home');
    if (target === 'profile') openProfile(null);
    else setView(target);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const handleFooterNavigate = (target: FooterNavTarget) => {
    switch (target) {
      case 'quick_play':
      case 'ranked':
        setLobbySeoSlug('home');
        setView('lobby');
        break;
      case 'four_player':
        setLobbySeoSlug('four-player-arena');
        setView('lobby');
        break;
      case 'computer':
        startMatch({ mode: 'computer', aiDifficulty: 'casual' });
        setView('match');
        break;
      case 'tournaments':
        setView('tournaments');
        break;
      case 'rankings':
        setView('leaderboard');
        break;
      case 'tutorial':
        setView('tutorial');
        break;
      case 'puzzles':
        setView('puzzles');
        break;
      case 'about':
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
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const navGroups: Array<{
    label: string;
    items: Array<{ id: ActiveView; label: string; testId: string; icon: React.ReactNode }>;
  }> = [
    {
      label: 'Play',
      items: [
        { id: 'lobby', label: 'Play', testId: 'nav-play', icon: <Home className="h-4 w-4" /> },
        {
          id: hasOnlineMatch ? 'online_match' : 'match',
          label: hasOnlineMatch ? 'Active Match' : gamePly > 0 ? 'Active Match' : 'Arena',
          testId: 'nav-arena',
          icon: <Swords className="h-4 w-4" />,
        },
        { id: 'tournaments', label: 'Tournaments', testId: 'nav-tournaments', icon: <Award className="h-4 w-4" /> },
        { id: 'puzzles', label: 'Puzzles', testId: 'nav-puzzles', icon: <Puzzle className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Community',
      items: [
        { id: 'leaderboard', label: 'Rankings', testId: 'nav-rankings', icon: <Trophy className="h-4 w-4" /> },
        { id: 'profile', label: 'Profile', testId: 'nav-profile', icon: <UserRound className="h-4 w-4" /> },
        { id: 'tutorial', label: 'How to Play', testId: 'nav-tutorial', icon: <BookOpen className="h-4 w-4" /> },
      ],
    },
    {
      label: 'Customization',
      items: [
        { id: 'studio', label: 'Board Studio', testId: 'nav-settings', icon: <Palette className="h-4 w-4" /> },
        { id: 'settings', label: 'Settings', testId: 'nav-preferences', icon: <Settings className="h-4 w-4" /> },
        ...(isAdmin
          ? [{ id: 'admin' as ActiveView, label: 'Super Admin', testId: 'nav-admin', icon: <Shield className="h-4 w-4" /> }]
          : []),
      ],
    },
  ];

  const isInMatchView = view === 'match' || view === 'online_match';

  return (
    <div className="flex min-h-dvh w-full bg-[var(--pc-bg)] text-[var(--pc-text)]">
      {/* Desktop Sticky Collapsible Sidebar (hidden during active gameplay for distraction-free focus) */}
      {!isInMatchView && (
        <aside
          data-testid="desktop-sidebar"
          className={`sticky top-0 hidden h-[100dvh] shrink-0 flex-col justify-between overflow-y-auto border-r border-[var(--pc-border)] bg-[var(--pc-surface)] transition-[width] duration-200 lg:flex ${
            sidebarCollapsed ? 'w-[74px] px-2.5 py-4' : 'w-[236px] px-3.5 py-4'
          }`}
        >
          <div className="space-y-5">
            <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2.5' : 'justify-between gap-1.5'}`}>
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
                className="rounded-lg border border-transparent p-1.5 text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            </div>

            <nav className="space-y-4" aria-label="Main navigation">
              {navGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  {!sidebarCollapsed ? (
                    <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--pc-text-muted)]/75">
                      {group.label}
                    </div>
                  ) : (
                    <div className="mx-auto my-1.5 h-px w-6 bg-[var(--pc-border)]" aria-hidden="true" />
                  )}

                  <div className="space-y-0.5">
                    {group.items.map((item) => {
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
                          className={`group relative flex w-full items-center rounded-lg px-2.5 py-2 text-[13px] font-semibold transition ${
                            sidebarCollapsed ? 'justify-center' : 'gap-2.5'
                          } ${
                            active
                              ? 'bg-[#8B5CF6]/14 text-[var(--pc-text)] ring-1 ring-[#8B5CF6]/30'
                              : 'text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]'
                          }`}
                        >
                          {active && !sidebarCollapsed && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-r-full bg-[#8B5CF6]"
                            />
                          )}
                          <span className={active ? 'text-[#A78BFA]' : 'transition group-hover:text-[var(--pc-text)]'}>
                            {item.icon}
                          </span>
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </div>

          {/* Identity + Status + Theme */}
          <div className="space-y-2 border-t border-[var(--pc-border)] pt-3.5">
            <button
              type="button"
              data-testid="sidebar-identity-btn"
              onClick={() => setNameModalOpen(true)}
              title={profile ? `${profile.display_name} — Manage player account` : 'Set Player Name'}
              className={`flex w-full items-center rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/75 p-2 text-left transition hover:border-[#8B5CF6]/45 ${
                sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold text-white shadow-xs"
                  style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
                >
                  {(profile?.display_name || 'P').slice(0, 1).toUpperCase()}
                </span>
                {!sidebarCollapsed && (
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                      {profile?.display_name ?? 'Set Player Name'}
                    </div>
                    <div className="truncate text-[10px] text-[var(--pc-text-muted)]">
                      {profile
                        ? profile.is_guest
                          ? 'Guest · Save progress'
                          : `Rating ${profile.elo_rating}`
                        : 'Guest or Email Login'}
                    </div>
                  </div>
                )}
              </div>
              {!sidebarCollapsed && <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--pc-text-muted)]" />}
            </button>

            <div className={`grid gap-1.5 ${sidebarCollapsed ? 'grid-cols-1' : 'grid-cols-2'}`}>
              <div
                data-testid="network-status-badge"
                title={isOnline ? 'Online' : 'Offline Mode'}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                  isOnline
                    ? 'border-[#34D399]/25 bg-[#34D399]/10 text-emerald-300'
                    : 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                }`}
              >
                {isOnline ? <Wifi className="h-3.5 w-3.5 shrink-0" /> : <WifiOff className="h-3.5 w-3.5 shrink-0" />}
                {!sidebarCollapsed && <span className="truncate">{isOnline ? 'Online' : 'Offline Mode'}</span>}
              </div>

              <button
                type="button"
                onClick={toggleUITheme}
                title={uiTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/55 px-2 py-1.5 text-[11px] font-semibold text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)]"
              >
                {uiTheme === 'dark' ? <Moon className="h-3.5 w-3.5 shrink-0" /> : <Sun className="h-3.5 w-3.5 shrink-0" />}
                {!sidebarCollapsed && <span className="truncate">{uiTheme === 'dark' ? 'Dark' : 'Light'}</span>}
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header (56px) */}
        {!isInMatchView && (
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[var(--pc-border)] bg-[var(--pc-surface)]/92 px-3.5 backdrop-blur-md lg:hidden">
            <button type="button" onClick={() => setView('lobby')} className="focus:outline-none">
              <BrandLogo compact={false} />
            </button>
            <div className="flex items-center gap-1.5">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  aria-label="Super Admin"
                  className="rounded-lg border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 p-2 text-[#C4B5FD]"
                >
                  <Shield className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                data-testid="mobile-identity-btn"
                onClick={() => setNameModalOpen(true)}
                className="inline-flex max-w-[136px] items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-1.5 text-xs font-bold text-[var(--pc-text)] transition hover:border-[#8B5CF6]/45"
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
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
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

        {queueTicket && queueTicket.status === 'searching' && view !== 'lobby' && (
          <div
            data-testid="global-searching-banner"
            className="flex items-center justify-between gap-3 border-b border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-4 py-2 text-xs font-semibold text-[#E9D5FF]"
          >
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-ping rounded-full bg-[#22D3EE]" />
              <span>
                Searching for {queueTicket.mode === 'ranked' ? 'Ranked' : 'Quick Play'} opponent…
              </span>
            </div>
            <button
              type="button"
              onClick={() => void cancelQueue()}
              className="rounded-md border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--pc-text)]"
            >
              Cancel
            </button>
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
                onFindNewOpponent={(mode, timeSec, incSec) => {
                  setView('lobby');
                  void startQueue(mode, timeSec, incSec).then((matchedId) => {
                    if (matchedId) setView('online_match');
                  });
                }}
                onOpenTournamentBracket={() => setView('tournaments')}
              />
            )}
            {view === 'match' && (
              <MatchPage
                onBackToLobby={() => setView('lobby')}
                onOpenSettings={() => setView('studio')}
                onOpenLocalReplay={openLocalReplay}
              />
            )}
            {view === 'puzzles' && <PuzzlesPage />}
            {view === 'leaderboard' && (
              <LeaderboardPage onSelectPlayer={(uname) => openProfile(uname)} />
            )}
            {view === 'profile' && (
              <ProfilePage
                username={selectedProfileUsername}
                initialSection={profileSection}
                onOpenReplay={openReplay}
                onOpenNameModal={() => setNameModalOpen(true)}
              />
            )}
            {view === 'replay' && (
              <ReplayStudioPage
                matchId={selectedReplayMatchId}
                localReplay={selectedLocalReplay}
                autoAnalyze={replayAutoAnalyze}
                onBack={() => setView('lobby')}
                onOpenProfile={(uname) => openProfile(uname)}
                onPlayFromPosition={(state) => {
                  startCustomState(state, 'advanced');
                  setView('match');
                }}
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
      </div>

      {/* Translucent Floating Scroll-Aware Mobile Navigation */}
      <MobileFloatingNav
        activeView={view}
        hiddenForMatch={isInMatchView}
        profile={profile}
        hasActiveOnlineMatch={hasActiveOnlineMatch}
        isAdmin={isAdmin}
        uiTheme={uiTheme}
        reducedMotion={reducedMotion}
        onNavigate={handleMobileNav}
        onQuickPlay={() => {
          setView('lobby');
          void startQueue('quick', 300, 3).then((matchedId) => {
            if (matchedId) setView('online_match');
          });
        }}
        onPlayComputer={() => {
          startMatch({ mode: 'computer', aiDifficulty: 'casual' });
          setView('match');
        }}
        onCreateFriendRoom={() => {
          void createPrivateRoom({
            mode: 'friend',
            player_count: 2,
            board_size: 9,
            walls_per_player: 10,
            time_control_sec: 300,
            increment_sec: 3,
            is_public: false,
          }).then((r) => {
            if (r) setView('room');
          });
        }}
        onCreate4PRoom={() => {
          void createPrivateRoom({
            mode: 'four_player',
            player_count: 4,
            board_size: 9,
            walls_per_player: 5,
            time_control_sec: 300,
            increment_sec: 3,
            is_public: true,
          }).then((r) => {
            if (r) setView('room');
          });
        }}
        onOpenNameModal={() => setNameModalOpen(true)}
        onToggleTheme={toggleUITheme}
      />

      <PlayerNameModal
        open={nameModalOpen}
        onClose={() => setNameModalOpen(false)}
        onNavigateProfile={() => openProfile(null, 'overview')}
        onNavigateMatchHistory={() => openProfile(null, 'history')}
        onNavigateAccountSettings={() => openProfile(null, 'settings')}
        onNavigateChangePassword={() => openProfile(null, 'password')}
      />
    </div>
  );
};

export default App;
