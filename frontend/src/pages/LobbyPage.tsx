import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Clock,
  Compass,
  Cpu,
  Eye,
  Flame,
  Gamepad2,
  KeyRound,
  Layers,
  Play,
  PlayCircle,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Swords,
  Trophy,
  UserPlus,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import { HeroBoardArt } from '../components/HeroBoardArt';
import {
  FourPlayerArenaArt,
  FriendsArenaArt,
  PathBotArt,
  RankedArenaArt,
} from '../components/ModeIllustrations';
import { FriendsDrawer } from '../components/FriendsDrawer';
import {
  MatchConfigDialog,
  type ConfigDialogMode,
  type MatchConfigResult,
} from '../components/MatchConfigDialog';
import { BOT_PERSONALITIES, type AIDifficulty, type BotPersonality } from '../ai/types';
import { getDailyClashNumber, loadDailyClashRecord } from '../puzzles/dailyClash';
import {
  api,
  type DirectChallengeDTO,
  type LobbyStatsDTO,
  type MatchHistoryItemDTO,
} from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useGameStore, type ArcadeModifier, type TimeControl } from '../stores/useGameStore';
import { useOnlineStore } from '../stores/useOnlineStore';
import { usePwaStore } from '../stores/usePwaStore';

interface LobbyPageProps {
  onEnterOfflineMatch: () => void;
  onEnterOnlineMatch: () => void;
  onEnterRoom: () => void;
  onOpenTutorial: () => void;
  onOpenSettings: () => void;
  onOpenNameModal: () => void;
  onOpenPuzzles: () => void;
  onOpenLeaderboard: () => void;
  onOpenTournaments: () => void;
  onOpenProfile: (username: string | null) => void;
  onOpenReplay: (matchId: string) => void;
}

const AI_PRESETS: Array<{ id: AIDifficulty; label: string; name: string }> = [
  { id: 'beginner', label: 'L1', name: 'Beginner' },
  { id: 'casual', label: 'L2', name: 'Casual' },
  { id: 'intermediate', label: 'L3', name: 'Tactical' },
  { id: 'advanced', label: 'L4', name: 'Advanced' },
  { id: 'expert', label: 'L5', name: 'Expert' },
];

function formatTimeControl(sec?: number, inc?: number): string {
  if (!sec || sec <= 0) return 'Untimed';
  const mins = Math.round(sec / 60);
  return `${mins}+${inc ?? 0}`;
}

function formatElapsed(iso?: string): string {
  if (!iso) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export const LobbyPage: React.FC<LobbyPageProps> = ({
  onEnterOfflineMatch,
  onEnterOnlineMatch,
  onEnterRoom,
  onOpenTutorial,
  onOpenNameModal,
  onOpenPuzzles,
  onOpenTournaments,
  onOpenProfile,
  onOpenReplay,
}) => {
  const { profile, token, ensureSession } = useAuthStore();
  const isOnline = usePwaStore((s) => s.isOnline);
  const startMatch = useGameStore((s) => s.startMatch);
  const savedGameMeta = useGameStore((s) => s.savedGameMeta);
  const checkSavedGame = useGameStore((s) => s.checkSavedGame);
  const resumeSavedOfflineGame = useGameStore((s) => s.resumeSavedGame);
  const discardSavedGame = useGameStore((s) => s.discardSavedGame);

  const {
    match: activeOnlineMatch,
    ticket: queueTicket,
    queueJoining,
    errorToast: onlineError,
    createPrivateRoom: createRoom,
    joinRoomByCode,
    startQueue: startMatchmaking,
    cancelQueue: cancelMatchmaking,
    loadMatch,
    clearError,
  } = useOnlineStore();

  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('casual');
  const [aiPersonality, setAiPersonality] = useState<BotPersonality>('balanced');
  const [arcadeModifier, setArcadeModifier] = useState<ArcadeModifier>('standard');
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [incomingChallenges, setIncomingChallenges] = useState<DirectChallengeDTO[]>([]);
  const [quickTimePreset, setQuickTimePreset] = useState<{ label: string; sec: number; inc: number }>({ label: '5+3', sec: 300, inc: 3 });
  const dailyClashNum = getDailyClashNumber();
  const dailySolvedToday = Boolean(loadDailyClashRecord()?.solved);
  const [joinCode, setJoinCode] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const [lobby, setLobby] = useState<LobbyStatsDTO | null>(null);
  const [lobbyLoading, setLobbyLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [pageOffset, setPageOffset] = useState(0);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryItemDTO[]>([]);
  const [configMode, setConfigMode] = useState<ConfigDialogMode | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const PAGE_SIZE = 6;
  const pollAbortRef = useRef<AbortController | null>(null);

  const fetchLobby = useCallback(
    async (silent = false) => {
      if (!isOnline) return;
      pollAbortRef.current?.abort();
      const ctrl = new AbortController();
      pollAbortRef.current = ctrl;
      if (!silent) setLobbyLoading(true);
      try {
        const data = await api.lobbyStats(token, {
          q: searchQuery,
          mode: modeFilter,
          limit: PAGE_SIZE,
          offset: pageOffset,
          signal: ctrl.signal,
        });
        setLobby(data);
      } catch {
        // Ignore aborted or transient offline errors
      } finally {
        if (!silent) setLobbyLoading(false);
      }
    },
    [isOnline, token, searchQuery, modeFilter, pageOffset]
  );

  useEffect(() => {
    void fetchLobby(false);
    const id = window.setInterval(() => void fetchLobby(true), 5000);
    return () => {
      window.clearInterval(id);
      pollAbortRef.current?.abort();
    };
  }, [fetchLobby]);

  useEffect(() => {
    void checkSavedGame();
  }, [checkSavedGame]);

  useEffect(() => {
    if (!token || !isOnline) {
      setRecentMatches([]);
      setIncomingChallenges([]);
      return;
    }
    api
      .matchHistory(token)
      .then((res) => setRecentMatches(res.matches.slice(0, 4)))
      .catch(() => {});
    const pollChallenges = () => {
      api
        .listFriends(token)
        .then((res) => setIncomingChallenges(res.incoming_challenges))
        .catch(() => {});
    };
    pollChallenges();
    const id = window.setInterval(pollChallenges, 10000);
    return () => window.clearInterval(id);
  }, [token, isOnline]);

  const handleQuickPlay = async (timeSec = 300, incSec = 3) => {
    clearError();
    setStatusNotice(null);
    const tok = await ensureSession();
    if (!tok) return;
    const matchedId = await startMatchmaking('quick', timeSec, incSec);
    if (matchedId) {
      onEnterOnlineMatch();
    }
  };

  const handleRankedPlay = async (timeSec = 300, incSec = 3) => {
    clearError();
    setStatusNotice(null);
    const tok = await ensureSession();
    if (!tok) return;
    if (profile?.is_guest) {
      const matchedId = await startMatchmaking('quick', timeSec, incSec);
      if (matchedId) {
        onEnterOnlineMatch();
      } else {
        setStatusNotice('Queued in competitive 1v1 Quick Play with your current player name.');
      }
      return;
    }
    const matchedId = await startMatchmaking('ranked', timeSec, incSec);
    if (matchedId) {
      onEnterOnlineMatch();
    }
  };

  const handleCreateFriendRoom = async (opts?: Partial<MatchConfigResult>) => {
    clearError();
    const room = await createRoom({
      mode: 'friend',
      player_count: opts?.playerCount ?? 2,
      board_size: opts?.boardSize ?? 9,
      walls_per_player: opts?.wallsPerPlayer ?? (opts?.playerCount === 4 ? 5 : 10),
      time_control_sec: opts?.timeControlSec ?? 300,
      increment_sec: opts?.incrementSec ?? 3,
      is_public: opts?.isPublic ?? false,
    });
    if (room) onEnterRoom();
  };

  const handleCreate4PRoom = async (opts?: Partial<MatchConfigResult>) => {
    clearError();
    const room = await createRoom({
      mode: 'four_player',
      player_count: 4,
      board_size: opts?.boardSize ?? 9,
      walls_per_player: opts?.wallsPerPlayer ?? 5,
      time_control_sec: opts?.timeControlSec ?? 300,
      increment_sec: opts?.incrementSec ?? 3,
      is_public: opts?.isPublic ?? true,
    });
    if (room) onEnterRoom();
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (!clean) return;
    clearError();
    const room = await joinRoomByCode(clean);
    if (room) onEnterRoom();
  };

  const handlePasteCode = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        setPasteFeedback('Paste manually (Ctrl/Cmd+V)');
        window.setTimeout(() => setPasteFeedback(null), 2200);
        return;
      }
      const raw = await navigator.clipboard.readText();
      const extracted = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8);
      if (extracted) {
        setJoinCode(extracted);
        setPasteFeedback('Code pasted');
      } else {
        setPasteFeedback('Clipboard empty');
      }
      window.setTimeout(() => setPasteFeedback(null), 2000);
    } catch {
      setPasteFeedback('Use Ctrl/Cmd+V to paste');
      window.setTimeout(() => setPasteFeedback(null), 2200);
    }
  };

  const buildTimeControl = (sec: number, inc: number): TimeControl => {
    if (sec <= 0) {
      return { id: 'untimed', label: 'No Clock', initialSeconds: 0, incrementSeconds: 0 };
    }
    const label = formatTimeControl(sec, inc);
    return { id: label, label, initialSeconds: sec, incrementSeconds: inc };
  };

  const handleStartLocal4P = (opts?: Partial<MatchConfigResult>) => {
    const seats = opts?.localSeats ?? ['human', 'casual', 'casual', 'casual'];
    const aiSlots = seats.map((seat) => seat !== 'human');
    const firstBotDiff = seats.find((seat): seat is AIDifficulty => seat !== 'human') ?? 'casual';
    startMatch({
      mode: 'local_4p',
      playerCount: 4,
      boardSize: opts?.boardSize ?? 9,
      wallsPerPlayer: opts?.wallsPerPlayer ?? 5,
      aiDifficulty: firstBotDiff,
      aiSlots,
      timeControl: buildTimeControl(opts?.timeControlSec ?? 300, opts?.incrementSec ?? 3),
    });
    onEnterOfflineMatch();
  };

  const handleConfigStart = async (cfg: MatchConfigResult) => {
    setConfigMode(null);
    if (cfg.mode === 'quick') {
      await handleQuickPlay(cfg.timeControlSec, cfg.incrementSec);
    } else if (cfg.mode === 'ranked') {
      await handleRankedPlay(cfg.timeControlSec, cfg.incrementSec);
    } else if (cfg.mode === 'friend') {
      await handleCreateFriendRoom(cfg);
    } else if (cfg.mode === 'four_player_online') {
      await handleCreate4PRoom(cfg);
    } else if (cfg.mode === 'four_player_local') {
      handleStartLocal4P(cfg);
    } else if (cfg.mode === 'computer' || cfg.mode === 'custom') {
      startMatch({
        mode: cfg.playerCount === 4 ? 'local_4p' : 'computer',
        playerCount: cfg.playerCount,
        boardSize: cfg.boardSize,
        wallsPerPlayer: cfg.wallsPerPlayer,
        aiDifficulty: cfg.aiDifficulty,
        aiPersonality: cfg.aiPersonality,
        aiSlots: cfg.playerCount === 4 ? [false, true, true, true] : [false, true],
        timeControl: buildTimeControl(cfg.timeControlSec, cfg.incrementSec),
      });
      onEnterOfflineMatch();
    } else if (cfg.mode === 'local') {
      startMatch({
        mode: 'local',
        playerCount: 2,
        boardSize: cfg.boardSize,
        wallsPerPlayer: cfg.wallsPerPlayer,
        aiSlots: [false, false],
        timeControl: buildTimeControl(cfg.timeControlSec, cfg.incrementSec),
      });
      onEnterOfflineMatch();
    }
  };

  const onlinePlayers = lobby?.online_players ?? 0;
  const playersInGame = lobby?.players_in_game ?? 0;
  const activeMatchesCount = lobby?.active_matches_count ?? 0;
  const openRooms = lobby?.open_rooms ?? [];
  const liveMatches = lobby?.live_matches ?? [];
  const totalLive = lobby?.live_matches_total ?? liveMatches.length;
  const totalRooms = lobby?.open_rooms_total ?? openRooms.length;
  const hasNextPage = pageOffset + PAGE_SIZE < Math.max(totalLive, totalRooms);

  return (
    <div className="mx-auto max-w-[1440px] space-y-8 px-4 py-5 pb-6 sm:px-6 lg:px-8 lg:py-7">
      {/* Contextual Status Banners */}
      {!isOnline && (
        <div
          data-testid="lobby-offline-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-200"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. Play vs PathBot and Local 2P/4P Arena work seamlessly without internet.</span>
          </div>
        </div>
      )}

      {queueTicket && queueTicket.status === 'searching' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#8B5CF6]/45 bg-[#8B5CF6]/14 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[#22D3EE]" />
            <div>
              <div className="text-xs font-bold text-[var(--pc-text)]">
                Searching for {queueTicket.mode === 'ranked' ? 'Ranked' : 'Quick Play'} opponent…
              </div>
              <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                {formatTimeControl(queueTicket.time_control_sec, queueTicket.increment_sec)} · Authoritative pairing
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void cancelMatchmaking()}
            className="rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pc-text)] transition hover:bg-[var(--pc-elevated)]"
          >
            Cancel Queue
          </button>
        </div>
      )}

      {incomingChallenges.length > 0 && (
        <div
          data-testid="incoming-challenge-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/45 bg-amber-500/12 px-4 py-3"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <Swords className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="font-bold text-[var(--pc-text)]">
              {incomingChallenges[0].challenger.display_name} challenged you to a{' '}
              {Math.round(incomingChallenges[0].time_control_sec / 60)}+{incomingChallenges[0].increment_sec} duel!
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!token) return;
                const res = await api.respondDirectChallenge(incomingChallenges[0].id, 'accept', token);
                setIncomingChallenges((prev) => prev.slice(1));
                if (res.match?.id) {
                  const ok = await loadMatch(res.match.id);
                  if (ok) onEnterOnlineMatch();
                }
              }}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Accept Duel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!token) return;
                await api.respondDirectChallenge(incomingChallenges[0].id, 'decline', token);
                setIncomingChallenges((prev) => prev.slice(1));
              }}
              className="rounded-lg border border-[var(--pc-border)] px-2.5 py-1.5 text-xs text-[var(--pc-text-muted)]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {(onlineError || statusNotice) && (
        <div className="rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-4 py-2.5 text-xs font-medium text-[var(--pc-text)]">
          {onlineError || statusNotice}
        </div>
      )}

      {savedGameMeta && (
        <div
          data-testid="saved-offline-game-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#34D399]/35 bg-[#34D399]/10 px-4 py-3"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <PlayCircle className="h-4 w-4 shrink-0 text-[#34D399]" />
            <span className="font-bold text-[var(--pc-text)]">
              Unfinished Offline Match ({savedGameMeta.playerCount}P · {savedGameMeta.ply} plies)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="resume-offline-game-btn"
              onClick={async () => {
                const ok = await resumeSavedOfflineGame();
                if (ok) onEnterOfflineMatch();
              }}
              className="rounded-lg bg-[#34D399] px-3.5 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
            >
              Resume Match
            </button>
            <button
              type="button"
              onClick={() => void discardSavedGame()}
              className="rounded-lg border border-[var(--pc-border)] px-2.5 py-1.5 text-xs text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 1 — EPIC COMPETITIVE HERO
         ===================================================================== */}
      <section className="pc-hero-surface pc-grid-backdrop relative overflow-hidden rounded-2xl p-5 sm:p-7 lg:p-9">
        {/* Restrained ambient lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 h-72 w-72 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #8B5CF6 0%, transparent 70%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-28 h-72 w-72 rounded-full opacity-15 blur-3xl"
          style={{ background: 'radial-gradient(circle, #22D3EE 0%, transparent 70%)' }}
        />

        <div className="relative grid items-center gap-7 lg:grid-cols-[1.2fr_0.95fr] lg:gap-10">
          <div className="space-y-5">
            {/* Brand eyebrow + Live Server Ticker */}
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/14 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#C4B5FD]">
                <Swords className="h-3.5 w-3.5" />
                Play PathClash
              </h2>

              <span
                data-testid="lobby-presence-ticker"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-[var(--pc-border)] bg-[var(--pc-surface)]/80 px-3 py-1 text-xs font-medium text-[var(--pc-text-muted)]"
              >
                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                <strong className="font-mono-num text-[var(--pc-text)]">{onlinePlayers}</strong> online
                <span className="opacity-35">·</span>
                <strong className="font-mono-num text-[var(--pc-text)]">{playersInGame}</strong> competing
                <span className="opacity-35">·</span>
                <strong className="font-mono-num text-[var(--pc-text)]">{activeMatchesCount}</strong> live{' '}
                {activeMatchesCount === 1 ? 'match' : 'matches'}
                {(lobby?.waiting_rooms_count ?? totalRooms) > 0 && (
                  <>
                    <span className="opacity-35">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.waiting_rooms_count ?? totalRooms}
                    </strong>{' '}
                    open {(lobby?.waiting_rooms_count ?? totalRooms) === 1 ? 'room' : 'rooms'}
                  </>
                )}
                {(lobby?.players_searching ?? 0) > 0 && (
                  <>
                    <span className="opacity-35">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.players_searching}
                    </strong>{' '}
                    searching
                  </>
                )}
                {(lobby?.spectators_count ?? 0) > 0 && (
                  <>
                    <span className="opacity-35">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.spectators_count}
                    </strong>{' '}
                    watching
                  </>
                )}
              </span>
            </div>

            {/* Epic Display Headline */}
            <div className="space-y-2.5">
              <h1 className="text-3xl font-black tracking-tight text-[var(--pc-text)] sm:text-4xl lg:text-[2.85rem] lg:leading-[1.08]">
                Every move. Every wall.{' '}
                <span className="bg-gradient-to-r from-[#8B5CF6] via-[#A78BFA] to-[#22D3EE] bg-clip-text text-transparent">
                  Every victory.
                </span>
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-[var(--pc-text-muted)] sm:text-[15px]">
                Play PathClash, a free online barricade and path-racing strategy board game on a 9×9
                grid. Challenge friends, compete in 1v1 or four-player arena, solve tactical puzzles,
                and master PathBot AI offline.
              </p>
            </div>

            {/* Compact Mobile Tactical Board Preview */}
            <div className="lg:hidden">
              <HeroBoardArt compact />
            </div>

            {/* Quick Time Control Presets (Bullet 1+0, Blitz 3+2, Rapid 5+3) */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                Clock:
              </span>
              {[
                { label: '1+0 Bullet', short: '1+0', sec: 60, inc: 0 },
                { label: '3+2 Blitz', short: '3+2', sec: 180, inc: 2 },
                { label: '5+3 Rapid', short: '5+3', sec: 300, inc: 3 },
              ].map((tc) => {
                const active = quickTimePreset.sec === tc.sec && quickTimePreset.inc === tc.inc;
                return (
                  <button
                    key={tc.short}
                    type="button"
                    data-testid={`time-preset-${tc.short}`}
                    onClick={() => setQuickTimePreset({ label: tc.short, sec: tc.sec, inc: tc.inc })}
                    className={`rounded-lg border px-2.5 py-1 font-mono-num text-[11px] font-bold transition ${
                      active
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/18 text-[#7C3AED] dark:text-[#C4B5FD]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface)]/80 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    {tc.label}
                  </button>
                );
              })}
            </div>

            {/* Clear CTA Hierarchy */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-testid="hero-quick-play-btn"
                disabled={!isOnline || queueJoining}
                onClick={() => void handleQuickPlay(quickTimePreset.sec, quickTimePreset.inc)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <Zap className="h-4 w-4" />
                {queueJoining ? 'Matching…' : `Quick Play (${quickTimePreset.label})`}
              </button>

              <button
                type="button"
                data-testid="hero-ranked-btn"
                disabled={!isOnline}
                onClick={() => setConfigMode('ranked')}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#22D3EE]/45 bg-[#22D3EE]/12 px-5 py-2.5 text-sm font-bold text-[#67E8F9] transition hover:bg-[#22D3EE]/20 disabled:opacity-50"
              >
                <Shield className="h-4 w-4" />
                Ranked Arena
              </button>

              <button
                type="button"
                data-testid="open-friends-drawer-btn"
                disabled={!isOnline}
                onClick={() => setFriendsOpen(true)}
                className="relative inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-4 py-2.5 text-xs font-bold text-[var(--pc-text)] transition hover:border-[#8B5CF6] disabled:opacity-50"
              >
                <Users className="h-4 w-4 text-[#8B5CF6]" />
                Friends
                {incomingChallenges.length > 0 && (
                  <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold text-slate-950">
                    {incomingChallenges.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenTutorial}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-transparent px-3.5 py-2.5 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <BookOpen className="h-4 w-4" />
                Academy
              </button>
            </div>
          </div>

          {/* Desktop Isometric 3D Strategy Board */}
          <div className="hidden lg:block">
            <HeroBoardArt />
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2 — PRIMARY GAME MODES (Asymmetric Gaming Showcase)
         ===================================================================== */}
      <section className="space-y-4" aria-label="Primary game modes">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-[var(--pc-text)] sm:text-lg">
              Choose Your Arena
            </h2>
            <p className="text-xs text-[var(--pc-text-muted)]">
              Jump into ranked competition, sharpen tactics against PathBot, or challenge friends.
            </p>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Card 1: Ranked & Quick Match (4 cols) */}
          <div className="pc-panel-interactive flex flex-col justify-between rounded-2xl p-5 lg:col-span-4">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#8B5CF6]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C4B5FD]">
                    Competitive 1v1
                  </span>
                  <h3 className="mt-2 text-base font-extrabold text-[var(--pc-text)]">
                    Ranked Arena
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--pc-text-muted)]">
                    Server-validated clocks, Elo progression, and instant online pairing.
                  </p>
                </div>
                <RankedArenaArt className="h-16 w-24 shrink-0" />
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfigMode('ranked')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6]/15 px-3.5 py-2.5 text-xs font-bold text-[#C4B5FD] ring-1 ring-[#8B5CF6]/35 transition hover:bg-[#8B5CF6] hover:text-white disabled:opacity-50"
              >
                <Shield className="h-3.5 w-3.5" /> Enter Queue
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfigMode('quick')}
                title="Choose time control"
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2.5 text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)] disabled:opacity-50"
              >
                <Sliders className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Card 2: Play vs PathBot (5 cols — featured tactile AI selector) */}
          <div className="pc-panel-interactive flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#22D3EE]/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#67E8F9]">
                    Offline Ready
                  </span>
                  <span className="font-mono-num text-[10px] font-semibold text-[var(--pc-text-muted)]">
                    5 AI Tiers
                  </span>
                </div>
                <h3 className="mt-2 text-base font-extrabold text-[var(--pc-text)]">
                  Play vs PathBot
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--pc-text-muted)]">
                  Train openings and barricade traps offline — from relaxed beginner to deep endgame search.
                </p>
              </div>
              <PathBotArt className="h-16 w-24 shrink-0" />
            </div>

            {/* Bot Personality Selector */}
            <div className="mt-3 flex flex-wrap items-center gap-1">
              {BOT_PERSONALITIES.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  data-testid={`bot-personality-${bp.id}`}
                  title={bp.tagline}
                  onClick={() => setAiPersonality(bp.id)}
                  className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                    aiPersonality === bp.id
                      ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#0E7490] dark:text-[#67E8F9]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {bp.icon} {bp.shortLabel}
                </button>
              ))}
            </div>

            {/* Arcade Modifiers */}
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'standard', label: 'Standard' },
                  { id: 'fog_of_war', label: '🌫️ Fog of War' },
                  { id: 'fortress', label: '🏰 Fortress (14W)' },
                ] as const
              ).map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  data-testid={`arcade-modifier-${mod.id}`}
                  onClick={() => setArcadeModifier(mod.id)}
                  className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                    arcadeModifier === mod.id
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {mod.label}
                </button>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-1">
                {AI_PRESETS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    title={lvl.name}
                    onClick={() => setAiDifficulty(lvl.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                      aiDifficulty === lvl.id
                        ? 'bg-[#8B5CF6] text-white shadow-xs'
                        : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigMode('computer')}
                  title="Configure board, walls, and clock"
                  className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2.5 text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)]"
                >
                  <Sliders className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="play-computer-btn"
                  onClick={() => {
                    startMatch({ mode: 'computer', aiDifficulty, aiPersonality, arcadeModifier });
                    onEnterOfflineMatch();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--pc-elevated)] px-4 py-2.5 text-xs font-bold text-[var(--pc-text)] ring-1 ring-[var(--pc-border-strong)] transition hover:bg-[#8B5CF6] hover:text-white hover:ring-[#8B5CF6]"
                >
                  <Play className="h-3.5 w-3.5" /> Play Bot
                </button>
              </div>
            </div>
          </div>

          {/* Card 3: Play with Friends (3 cols) */}
          <div className="pc-panel-interactive flex flex-col justify-between rounded-2xl p-5 lg:col-span-3">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#34D399]/14 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Invite Code
                  </span>
                  <h3 className="mt-2 text-base font-extrabold text-[var(--pc-text)]">
                    Play with Friends
                  </h3>
                </div>
                <FriendsArenaArt className="h-14 w-20 shrink-0" />
              </div>
              <p className="text-xs leading-relaxed text-[var(--pc-text-muted)]">
                Create a private 2P or 4P room with a shareable invite link.
              </p>
            </div>

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                data-testid="create-friend-room-btn"
                disabled={!isOnline}
                onClick={() => void handleCreateFriendRoom()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#34D399]/14 px-3 py-2.5 text-xs font-bold text-emerald-300 ring-1 ring-[#34D399]/35 transition hover:bg-[#34D399] hover:text-slate-950 disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" /> Create Room
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => setConfigMode('friend')}
                title="Customize friend room"
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2.5 text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)] disabled:opacity-50"
              >
                <Sliders className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 3 — DEDICATED FOUR-PLAYER ARENA FEATURE SHOWCASE
         ===================================================================== */}
      <section
        data-testid="four-player-arena-section"
        aria-label="Four-Player Arena"
        className="pc-panel relative overflow-hidden rounded-2xl p-5 sm:p-6 lg:p-7"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -bottom-16 h-56 w-56 rounded-full opacity-15 blur-3xl"
          style={{ background: 'radial-gradient(circle, #22D3EE 0%, transparent 70%)' }}
        />

        <div className="relative grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#67E8F9]">
                <Users className="h-3.5 w-3.5" /> Four-Player Arena
              </span>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--pc-text-muted)]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#8B5CF6]" /> South
                </span>
                <span className="opacity-35">·</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#22D3EE]" /> North
                </span>
                <span className="opacity-35">·</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#FBBF24]" /> West
                </span>
                <span className="opacity-35">·</span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#EC4899]" /> East
                </span>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-[var(--pc-text)] sm:text-xl">
                Four Edges. Five Walls Each. Tactical Chaos.
              </h2>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[var(--pc-text-muted)] sm:text-sm">
                Every barricade shifts the race for three opponents at once. Host a public or private
                online 4-player lobby, or mix human seats and PathBot rivals locally on one device.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <button
                type="button"
                data-testid="create-4p-room-btn"
                disabled={!isOnline}
                onClick={() => void handleCreate4PRoom()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#22D3EE]/16 px-4 py-2 text-xs font-bold text-[#67E8F9] ring-1 ring-[#22D3EE]/40 transition hover:bg-[#22D3EE]/26 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> Create 4P Room
              </button>

              <button
                type="button"
                data-testid="launch-local-4p-btn"
                onClick={() => handleStartLocal4P()}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-4 py-2 text-xs font-bold text-[var(--pc-text)] transition hover:border-[#22D3EE]"
              >
                <Gamepad2 className="h-4 w-4" /> Local 4P + Bots
              </button>

              <button
                type="button"
                onClick={() => setConfigMode('four_player_local')}
                title="Configure 4P seats and board"
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--pc-border)] px-3 py-2 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Sliders className="h-3.5 w-3.5" /> Configure Seats
              </button>
            </div>
          </div>

          <div className="mx-auto md:mx-0">
            <FourPlayerArenaArt className="h-36 w-36 sm:h-40 sm:w-40" />
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 4 — SECONDARY GAME MODES
         ===================================================================== */}
      <section className="space-y-3" aria-label="Additional modes">
        <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-[var(--pc-text-muted)]">
          More Ways to Play
        </h2>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <button
            type="button"
            data-testid="hyper-blitz-7x7-btn"
            onClick={() => {
              startMatch({
                mode: 'computer',
                boardSize: 7,
                wallsPerPlayer: 6,
                aiDifficulty,
                aiPersonality,
                arcadeModifier: 'standard',
                timeControl: { id: '1+0', label: '1+0', initialSeconds: 60, incrementSeconds: 0 },
              });
              onEnterOfflineMatch();
            }}
            className="pc-panel-interactive flex items-center gap-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/18 text-amber-500">
              <Zap className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-[var(--pc-text)]">7×7 Hyper-Blitz</div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">1+0 · 6 Walls · Fast</div>
            </div>
          </button>

          <button
            type="button"
            data-testid="play-local-btn"
            onClick={() => {
              startMatch({ mode: 'local', playerCount: 2 });
              onEnterOfflineMatch();
            }}
            className="pc-panel-interactive flex items-center gap-3 rounded-xl p-3.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#22D3EE]/12 text-[#22D3EE]">
              <Swords className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-[var(--pc-text)]">Local 1v1</div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">Pass &amp; play offline</div>
            </div>
          </button>

          <button
            type="button"
            data-testid="custom-game-btn"
            onClick={() => setConfigMode('custom')}
            className="pc-panel-interactive flex items-center gap-3 rounded-xl p-3.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FBBF24]/14 text-[#FBBF24]">
              <Sliders className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-[var(--pc-text)]">Custom Game</div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">7×7, 9×9, 11×11 &amp; walls</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenPuzzles}
            className="pc-panel-interactive flex items-center gap-3 rounded-xl p-3.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#34D399]/14 text-[#34D399]">
              <Puzzle className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-[var(--pc-text)]">Tactical Puzzles</div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">Barricade drills</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTournaments}
            className="pc-panel-interactive flex items-center gap-3 rounded-xl p-3.5 text-left"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/14 text-[#A78BFA]">
              <Award className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="truncate text-xs font-extrabold text-[var(--pc-text)]">Tournaments</div>
              <div className="truncate text-[11px] text-[var(--pc-text-muted)]">Free competitive brackets</div>
            </div>
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 5 — DEDICATED JOIN A ROOM SECTION
         ===================================================================== */}
      <section className="pc-panel rounded-2xl p-4 sm:p-5" aria-label="Join a room">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/14 text-[#A78BFA]">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-[var(--pc-text)]">Join a Room by Code</h2>
              <p className="text-xs text-[var(--pc-text-muted)]">
                Have a 6-character invite code from a friend? Paste or enter it to jump straight in.
              </p>
            </div>
          </div>

          <form onSubmit={handleJoinByCode} className="flex flex-wrap items-center gap-2">
            <input
              data-testid="join-room-code-input"
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="e.g. A7K9P2"
              maxLength={8}
              className="min-h-[40px] w-40 flex-1 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3.5 py-2 font-mono-num text-xs font-bold uppercase tracking-[0.14em] text-[var(--pc-text)] outline-none focus:border-[#8B5CF6] sm:w-44 sm:flex-none"
            />
            <button
              type="button"
              onClick={() => void handlePasteCode()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)]"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              <span>{pasteFeedback ?? 'Paste'}</span>
            </button>
            <button
              type="submit"
              data-testid="join-room-submit-btn"
              disabled={!isOnline || !joinCode.trim()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-45"
            >
              Join Room <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </section>

      {/* =====================================================================
          SECTION 6 — LIVE ARENA & OPEN ROOMS
         ===================================================================== */}
      <section className="space-y-4" aria-label="Live arena and open rooms">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-[var(--pc-text)]">
              Live Arena &amp; Open Rooms
            </h2>
            <p className="text-xs text-[var(--pc-text-muted)]">
              Real-time public lobbies and active matches available to spectate.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pc-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setPageOffset(0);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Search players or code…"
                className="w-44 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 pr-3 pl-8.5 text-xs text-[var(--pc-text)] outline-none focus:border-[#8B5CF6] sm:w-52"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-0.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'quick', label: 'Quick' },
                { id: 'ranked', label: 'Ranked' },
                { id: 'four_player', label: '4P' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPageOffset(0);
                    setModeFilter(tab.id);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    modeFilter === tab.id
                      ? 'bg-[#8B5CF6] text-white'
                      : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void fetchLobby(false)}
              aria-label="Refresh live lobby"
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2 text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${lobbyLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-2">
          {/* Open Public Rooms */}
          <div className="pc-panel rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--pc-text)]">
                Open Public Rooms
              </h3>
              <span className="font-mono-num rounded-md bg-[var(--pc-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pc-text-muted)]">
                {totalRooms} waiting
              </span>
            </div>

            {openRooms.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/45 px-4 py-6 text-center">
                <p className="text-xs font-semibold text-[var(--pc-text)]">No open public rooms right now</p>
                <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                  Start Quick Play or create a room to invite friends.
                </p>
              </div>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {openRooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/65 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num rounded-md bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#C4B5FD]">
                          {room.code}
                        </span>
                        <span className="truncate text-xs font-bold text-[var(--pc-text)]">
                          {room.host_display_name || room.participants[0]?.profile.display_name || room.host_username}
                        </span>
                        <span className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                          {room.occupied_seats ?? room.participants.length}/{room.player_count}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--pc-text-muted)]">
                        <span>{room.board_size}×{room.board_size}</span>
                        <span>·</span>
                        <span className="font-mono-num">{formatTimeControl(room.time_control_sec, room.increment_sec)}</span>
                        <span>·</span>
                        <span>{room.walls_per_player} walls</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const joined = await joinRoomByCode(room.code);
                        if (joined) onEnterRoom();
                      }}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                        room.viewer_joined
                          ? 'bg-[#34D399] text-slate-950 hover:bg-emerald-300'
                          : 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                      }`}
                    >
                      {room.viewer_joined ? 'Resume Room' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Watch Live Matches — Real Database Matches Only */}
          <div className="pc-panel rounded-2xl p-4 sm:p-5" data-testid="watch-live-matches-panel">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--pc-text)]">
                  Watch Live Matches
                </h3>
              </div>
              <span className="font-mono-num rounded-md bg-[var(--pc-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pc-text-muted)]">
                {totalLive} active
              </span>
            </div>

            {liveMatches.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/45 px-4 py-6 text-center">
                <p className="text-xs font-semibold text-[var(--pc-text)]">No live matches in progress</p>
                <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                  Live online 1v1 and 4-player matches appear here automatically when players compete.
                </p>
              </div>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {liveMatches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/65 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.players.map((pl, idx) => (
                          <React.Fragment key={pl.id}>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pc-text)]">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: pl.avatar_color }}
                              />
                              <span className="max-w-[96px] truncate">{pl.display_name}</span>
                            </span>
                            {idx < m.players.length - 1 && (
                              <span className="text-[10px] text-[var(--pc-text-muted)]">
                                {m.players.length === 2 ? 'vs' : '·'}
                              </span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                        <span className="rounded bg-[#34D399]/15 px-1.5 py-0.5 font-sans font-bold uppercase text-emerald-300">
                          {m.player_count === 4 ? '4P Live' : m.mode}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" /> {formatTimeControl(m.time_control_sec, m.increment_sec)}
                        </span>
                        <span>{m.ply} plies</span>
                        <span>{formatElapsed(m.created_at ?? m.updated_at)}</span>
                        {(m.spectator_count ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[#22D3EE]">
                            <Eye className="h-3 w-3" /> {m.spectator_count}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="watch-live-btn"
                      onClick={async () => {
                        const ok = await loadMatch(m.id);
                        if (ok) onEnterOnlineMatch();
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#22D3EE]/45 bg-[#22D3EE]/12 px-3 py-1.5 text-xs font-bold text-[#0E7490] transition hover:bg-[#22D3EE]/22 dark:text-[#67E8F9]"
                    >
                      <Eye className="h-3.5 w-3.5" /> Watch Live
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(pageOffset > 0 || hasNextPage) && (
              <div className="mt-3 flex items-center justify-end gap-2 border-t border-[var(--pc-border)] pt-2.5">
                <button
                  type="button"
                  disabled={pageOffset === 0}
                  onClick={() => setPageOffset((o) => Math.max(0, o - PAGE_SIZE))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pc-text-muted)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3 w-3" /> Prev
                </button>
                <button
                  type="button"
                  disabled={!hasNextPage}
                  onClick={() => setPageOffset((o) => o + PAGE_SIZE)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pc-text-muted)] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 7 — DAILY TACTICAL CHALLENGE
         ===================================================================== */}
      <section
        aria-label="Daily tactical challenge"
        className="pc-panel relative overflow-hidden rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FBBF24]/15 text-[#FBBF24] ring-1 ring-[#FBBF24]/30">
              <Flame className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-extrabold text-[var(--pc-text)]">
                  Daily Clash #{dailyClashNum}
                </h2>
                <span className="rounded-md bg-[#FBBF24]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-[#FBBF24]">
                  {dailySolvedToday ? 'Solved Today ✓' : 'Global Daily Puzzle'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                One seeded board for everyone each day — build your streak and share your spoiler-free grid card.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="daily-clash-cta-btn"
            onClick={onOpenPuzzles}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FBBF24]/16 px-4 py-2 text-xs font-bold text-amber-700 ring-1 ring-[#FBBF24]/40 transition hover:bg-[#FBBF24] hover:text-slate-950 dark:text-[#FBBF24]"
          >
            <Puzzle className="h-4 w-4" /> {dailySolvedToday ? 'View Share Card' : 'Play Daily Clash'}
          </button>
        </div>
      </section>

      {/* =====================================================================
          SECTION 8 — COMPACT PERSONAL PLAYER ACTIVITY SUMMARY
         ===================================================================== */}
      <section className="pc-panel rounded-2xl p-4 sm:p-5" aria-label="Personal activity">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold text-white shadow-xs"
              style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
            >
              {(profile?.display_name || 'P').slice(0, 1).toUpperCase()}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => (profile ? onOpenProfile(profile.username) : onOpenNameModal())}
                  className="text-sm font-extrabold text-[var(--pc-text)] transition hover:text-[#A78BFA]"
                >
                  {profile?.display_name ?? 'Choose Your Player Name'}
                </button>
                {profile?.division && (
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      backgroundColor: `${profile.division.color}22`,
                      color: profile.division.color,
                    }}
                  >
                    {profile.division.label}
                  </span>
                )}
              </div>
              <div className="font-mono-num mt-0.5 text-xs text-[var(--pc-text-muted)]">
                {profile
                  ? `Rating ${profile.elo_rating} · Peak ${profile.peak_rating} · ${profile.wins}W-${profile.losses}L-${profile.draws}D`
                  : 'Instant guest play — switch to a permanent email account anytime'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeOnlineMatch && activeOnlineMatch.status === 'playing' && (
              <button
                type="button"
                onClick={onEnterOnlineMatch}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#34D399] px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
              >
                <Play className="h-3.5 w-3.5" /> Resume Online Match
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNameModal}
              className="rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[#8B5CF6]"
            >
              {profile ? 'Change Name' : 'Set Name'}
            </button>
            {profile && (
              <button
                type="button"
                onClick={() => onOpenProfile(profile.username)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:border-[var(--pc-border-strong)] hover:text-[var(--pc-text)]"
              >
                <Trophy className="h-3.5 w-3.5" /> Full Profile
              </button>
            )}
          </div>
        </div>

        {recentMatches.length > 0 && (
          <div className="mt-4 grid gap-2.5 border-t border-[var(--pc-border)] pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {recentMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  m.status === 'finished'
                    ? onOpenReplay(m.id)
                    : void loadMatch(m.id).then((ok) => ok && onEnterOnlineMatch())
                }
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/65 px-3 py-2.5 text-left transition hover:border-[#8B5CF6]/50"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--pc-text)]">
                    {m.players.map((p) => p.display_name).join(' vs ')}
                  </div>
                  <div className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                    {m.mode} · {m.ply} plies
                  </div>
                </div>
                <span className="shrink-0 text-[10px] font-bold uppercase text-[#A78BFA]">
                  {m.status === 'finished' ? 'Replay' : 'Live'}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* =====================================================================
          SECTION 9 — COMPACT HOW PATHCLASH WORKS INTRO
         ===================================================================== */}
      <section className="pc-panel rounded-2xl p-5" aria-label="How PathClash works">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--pc-text)]">How PathClash Works</h2>
            <p className="text-xs text-[var(--pc-text-muted)]">
              Three rules take thirty seconds to learn and a lifetime to master.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenTutorial}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-3.5 py-1.5 text-xs font-bold text-[var(--pc-text)] transition hover:border-[#8B5CF6]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#A78BFA]" /> Interactive Tutorial
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/55 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--pc-text)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#8B5CF6]/16 font-mono-num text-[11px] text-[#C4B5FD]">
                1
              </span>
              <Compass className="h-3.5 w-3.5 text-[#A78BFA]" />
              <span>Race Across the Grid</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
              Move your pawn one square per turn (or leap face-to-face rivals) to reach the opposite edge first.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/55 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--pc-text)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#22D3EE]/16 font-mono-num text-[11px] text-[#67E8F9]">
                2
              </span>
              <Layers className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>Place Tactical Walls</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
              Spend a turn placing a horizontal or vertical barricade to force your opponent onto a longer detour.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/55 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--pc-text)]">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#34D399]/16 font-mono-num text-[11px] text-emerald-300">
                3
              </span>
              <Cpu className="h-3.5 w-3.5 text-[#34D399]" />
              <span>Keep One Path Open</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--pc-text-muted)]">
              Every player must always retain at least one legal route to their goal — enforced live by the engine.
            </p>
          </div>
        </div>
      </section>

      <MatchConfigDialog
        open={configMode !== null}
        mode={configMode}
        onClose={() => setConfigMode(null)}
        onStart={(cfg) => void handleConfigStart(cfg)}
      />
      <FriendsDrawer
        open={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onEnterOnlineMatch={onEnterOnlineMatch}
        onOpenProfile={(u) => onOpenProfile(u)}
      />
    </div>
  );
};
