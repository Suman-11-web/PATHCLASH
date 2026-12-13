import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Eye,
  Flame,
  Gamepad2,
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
  MatchConfigDialog,
  type ConfigDialogMode,
  type MatchConfigResult,
} from '../components/MatchConfigDialog';
import type { AIDifficulty } from '../ai/types';
import {
  api,
  type LobbyStatsDTO,
  type MatchHistoryItemDTO,
} from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useGameStore, type TimeControl } from '../stores/useGameStore';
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

const AI_PRESETS: Array<{ id: AIDifficulty; label: string }> = [
  { id: 'beginner', label: 'L1' },
  { id: 'casual', label: 'L2' },
  { id: 'intermediate', label: 'L3' },
  { id: 'advanced', label: 'L4' },
  { id: 'expert', label: 'L5' },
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
  const [joinCode, setJoinCode] = useState('');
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
      return;
    }
    api
      .matchHistory(token)
      .then((res) => setRecentMatches(res.matches.slice(0, 4)))
      .catch(() => {});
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 pb-10 sm:px-6">
      {/* Offline Banner */}
      {!isOnline && (
        <div
          data-testid="lobby-offline-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>You are offline. Play vs PathBot and Local 2P/4P Arena work seamlessly without internet.</span>
          </div>
        </div>
      )}

      {/* Active Matchmaking Banner */}
      {queueTicket && queueTicket.status === 'searching' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-4 py-3">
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
            className="rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:bg-[var(--pc-elevated)]"
          >
            Cancel Queue
          </button>
        </div>
      )}

      {(onlineError || statusNotice) && (
        <div className="rounded-lg border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-4 py-2.5 text-xs text-[var(--pc-text)]">
          {onlineError || statusNotice}
        </div>
      )}

      {/* Resume Unfinished Offline Game Banner */}
      {savedGameMeta && (
        <div
          data-testid="saved-offline-game-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-3"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <PlayCircle className="h-4 w-4 text-emerald-400" />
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
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Resume Match
            </button>
            <button
              type="button"
              onClick={() => void discardSavedGame()}
              className="rounded-lg border border-[var(--pc-border)] px-2.5 py-1.5 text-xs text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* COMPACT COMPETITIVE HERO */}
      <section className="pc-panel relative overflow-hidden rounded-xl p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #8B5CF6 0%, transparent 70%)' }}
        />

        <div className="relative grid items-center gap-6 md:grid-cols-[1.35fr_0.85fr]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="inline-flex items-center gap-1.5 rounded-md border border-[#8B5CF6]/35 bg-[#8B5CF6]/12 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#C4B5FD]">
                Play PathClash
              </h2>
              <span
                data-testid="lobby-presence-ticker"
                className="inline-flex flex-wrap items-center gap-1.5 text-xs font-medium text-[var(--pc-text-muted)]"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <strong className="font-mono-num text-[var(--pc-text)]">{onlinePlayers}</strong> online
                <span className="opacity-40">·</span>
                <strong className="font-mono-num text-[var(--pc-text)]">{playersInGame}</strong> competing
                <span className="opacity-40">·</span>
                <strong className="font-mono-num text-[var(--pc-text)]">{activeMatchesCount}</strong> live{' '}
                {activeMatchesCount === 1 ? 'match' : 'matches'}
                {(lobby?.waiting_rooms_count ?? totalRooms) > 0 && (
                  <>
                    <span className="opacity-40">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.waiting_rooms_count ?? totalRooms}
                    </strong>{' '}
                    open {(lobby?.waiting_rooms_count ?? totalRooms) === 1 ? 'room' : 'rooms'}
                  </>
                )}
                {(lobby?.players_searching ?? 0) > 0 && (
                  <>
                    <span className="opacity-40">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.players_searching}
                    </strong>{' '}
                    searching
                  </>
                )}
                {(lobby?.spectators_count ?? 0) > 0 && (
                  <>
                    <span className="opacity-40">·</span>
                    <strong className="font-mono-num text-[var(--pc-text)]">
                      {lobby?.spectators_count}
                    </strong>{' '}
                    watching
                  </>
                )}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--pc-text)] sm:text-3xl">
                Think Ahead. Play Smarter.
              </h1>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[var(--pc-text-muted)]">
                Outmaneuver your rivals across a 9×9 tactical grid. Race to the opposite edge while
                shaping the battlefield with precision barricades.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                data-testid="hero-quick-play-btn"
                disabled={!isOnline || queueJoining}
                onClick={() => void handleQuickPlay(300, 3)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                <Zap className="h-4 w-4" /> {queueJoining ? 'Matching…' : 'Quick Play (5+3)'}
              </button>

              <button
                type="button"
                data-testid="hero-ranked-btn"
                disabled={!isOnline}
                onClick={() => setConfigMode('ranked')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-4 py-2.5 text-xs font-bold text-[#67E8F9] transition hover:bg-[#22D3EE]/18 disabled:opacity-50"
              >
                <Shield className="h-4 w-4" /> Ranked Arena
              </button>

              <button
                type="button"
                onClick={onOpenTutorial}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2.5 text-xs font-semibold text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <BookOpen className="h-3.5 w-3.5" /> Learn to Play
              </button>
            </div>
          </div>

          <div className="hidden md:block">
            <HeroBoardArt />
          </div>
        </div>
      </section>

      {/* GAME MODE DISCOVERY — ASYMMETRIC LAYOUT */}
      <section className="space-y-3" aria-label="Game modes">
        <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
          {/* Featured Mode 1: Play vs PathBot */}
          <div className="pc-panel flex flex-col justify-between rounded-xl p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#A78BFA]">
                  <Cpu className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--pc-text)]">Play vs PathBot</h3>
                  <p className="text-xs text-[var(--pc-text-muted)]">
                    5 adaptive skill tiers · Works 100% offline
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfigMode('computer')}
                title="Configure board, walls, and clock"
                className="rounded-lg border border-[var(--pc-border)] p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Sliders className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] p-1">
                {AI_PRESETS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setAiDifficulty(lvl.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${
                      aiDifficulty === lvl.id
                        ? 'bg-[#8B5CF6] text-white'
                        : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="play-computer-btn"
                onClick={() => {
                  startMatch({ mode: 'computer', aiDifficulty });
                  onEnterOfflineMatch();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pc-elevated)] px-4 py-2 text-xs font-bold text-[var(--pc-text)] ring-1 ring-[var(--pc-border-strong)] transition hover:bg-[#8B5CF6] hover:text-white hover:ring-[#8B5CF6]"
              >
                <Play className="h-3.5 w-3.5" /> Play Bot
              </button>
            </div>
          </div>

          {/* Featured Mode 2: Four-Player Arena */}
          <div
            data-testid="four-player-arena-section"
            className="pc-panel flex flex-col justify-between rounded-xl p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#22D3EE]/15 text-[#22D3EE]">
                  <Users className="h-5 w-5" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-[var(--pc-text)]">Four-Player Arena</h3>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#8B5CF6]" />
                      <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
                      <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                      <span className="h-2 w-2 rounded-full bg-[#EC4899]" />
                    </span>
                  </div>
                  <p className="text-xs text-[var(--pc-text-muted)]">
                    4 edges, 5 walls each · Online rooms or local with bots
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfigMode('four_player_local')}
                title="Configure 4P seats & board"
                className="rounded-lg border border-[var(--pc-border)] p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Sliders className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="create-4p-room-btn"
                disabled={!isOnline}
                onClick={() => void handleCreate4PRoom()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#22D3EE]/15 px-3 py-2 text-xs font-bold text-[#67E8F9] ring-1 ring-[#22D3EE]/35 transition hover:bg-[#22D3EE]/25 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" /> Create 4P Room
              </button>
              <button
                type="button"
                data-testid="launch-local-4p-btn"
                onClick={() => handleStartLocal4P()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-bold text-[var(--pc-text)] transition hover:border-[#22D3EE]"
              >
                <Gamepad2 className="h-3.5 w-3.5" /> Local 4P + Bots
              </button>
            </div>
          </div>
        </div>

        {/* Secondary Compact Mode Strip (6 distinct quick-action selectors) */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <button
            type="button"
            data-testid="create-friend-room-btn"
            disabled={!isOnline}
            onClick={() => void handleCreateFriendRoom()}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-[#8B5CF6]/50 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4 shrink-0 text-[#8B5CF6]" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Play Friends</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Private room</div>
            </div>
          </button>

          <button
            type="button"
            data-testid="play-local-btn"
            onClick={() => {
              startMatch({ mode: 'local', playerCount: 2 });
              onEnterOfflineMatch();
            }}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-[#22D3EE]/50"
          >
            <Swords className="h-4 w-4 shrink-0 text-[#22D3EE]" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Local 1v1</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Same device</div>
            </div>
          </button>

          <button
            type="button"
            data-testid="custom-game-btn"
            onClick={() => setConfigMode('custom')}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-[#8B5CF6]/50"
          >
            <Sliders className="h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Custom Game</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Size &amp; walls</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenPuzzles}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-emerald-400/50"
          >
            <Puzzle className="h-4 w-4 shrink-0 text-emerald-400" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Puzzles</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Tactical drills</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenPuzzles}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-orange-400/50"
          >
            <Flame className="h-4 w-4 shrink-0 text-orange-400" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Daily Puzzle</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Keep streak</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTournaments}
            className="pc-panel flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left transition hover:border-pink-400/50"
          >
            <Award className="h-4 w-4 shrink-0 text-pink-400" />
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-[var(--pc-text)]">Tournaments</div>
              <div className="truncate text-[10px] text-[var(--pc-text-muted)]">Free brackets</div>
            </div>
          </button>
        </div>
      </section>

      {/* LIVE LOBBY: JOIN CODE + SEARCH/FILTER + REAL ROOMS & REAL LIVE MATCHES */}
      <section className="space-y-3" aria-label="Live lobby">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
            <input
              data-testid="join-room-code-input"
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Room code (e.g. A7K9P2)"
              maxLength={8}
              className="w-44 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-3 py-1.5 font-mono-num text-xs font-bold uppercase tracking-wider text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
            />
            <button
              type="submit"
              data-testid="join-room-submit-btn"
              disabled={!isOnline || !joinCode.trim()}
              className="rounded-lg bg-[var(--pc-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--pc-text)] ring-1 ring-[var(--pc-border-strong)] hover:bg-[#8B5CF6] hover:text-white disabled:opacity-45"
            >
              Join Room
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pc-text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setPageOffset(0);
                  setSearchQuery(e.target.value);
                }}
                placeholder="Search players or code…"
                className="w-44 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-0.5">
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
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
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
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${lobbyLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* items-start prevents an empty rooms panel from stretching to match a long live-matches list */}
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {/* Open Public Rooms */}
          <div className="pc-panel rounded-xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--pc-text)]">
                Open Public Rooms
              </h2>
              <span className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                {totalRooms} waiting
              </span>
            </div>

            {openRooms.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/40 px-4 py-6 text-center">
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
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num rounded bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#C4B5FD]">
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
                          ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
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

          {/* Watch Live Matches — 100% REAL DATABASE MATCHES ONLY */}
          <div className="pc-panel rounded-xl p-4" data-testid="watch-live-matches-panel">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--pc-text)]">
                  Watch Live Matches
                </h2>
              </div>
              <span className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                {totalLive} active
              </span>
            </div>

            {liveMatches.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/40 px-4 py-6 text-center">
                <p className="text-xs font-semibold text-[var(--pc-text)]">No live matches in progress</p>
                <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                  Live online 1v1 and 4-player matches appear here automatically when players are competing.
                </p>
              </div>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {liveMatches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3 py-2.5"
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
                              <span className="max-w-[90px] truncate">{pl.display_name}</span>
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
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-sans font-bold uppercase text-emerald-300">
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
                      onClick={async () => {
                        const ok = await loadMatch(m.id);
                        if (ok) onEnterOnlineMatch();
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-2.5 py-1.5 text-xs font-bold text-[var(--pc-text)] hover:border-[#22D3EE] hover:text-[#67E8F9]"
                    >
                      <Eye className="h-3.5 w-3.5" /> Watch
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
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--pc-border)] px-2 py-1 text-[11px] font-semibold text-[var(--pc-text-muted)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3 w-3" /> Prev
                </button>
                <button
                  type="button"
                  disabled={!hasNextPage}
                  onClick={() => setPageOffset((o) => o + PAGE_SIZE)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--pc-border)] px-2 py-1 text-[11px] font-semibold text-[var(--pc-text-muted)] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* COMPACT PERSONAL ACTIVITY STRIP (REAL DATA ONLY) */}
      <section className="pc-panel rounded-xl p-4" aria-label="Personal activity">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold text-white"
              style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
            >
              {(profile?.display_name || 'P').slice(0, 1).toUpperCase()}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => (profile ? onOpenProfile(profile.username) : onOpenNameModal())}
                  className="text-sm font-bold text-[var(--pc-text)] hover:text-[#A78BFA]"
                >
                  {profile?.display_name ?? 'Choose Your Player Name'}
                </button>
                {profile?.division && (
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                    style={{
                      backgroundColor: `${profile.division.color}22`,
                      color: profile.division.color,
                    }}
                  >
                    {profile.division.label}
                  </span>
                )}
              </div>
              <div className="font-mono-num text-xs text-[var(--pc-text-muted)]">
                {profile
                  ? `Rating ${profile.elo_rating} · Peak ${profile.peak_rating} · ${profile.wins}W-${profile.losses}L-${profile.draws}D`
                  : 'Instant name-only identity — no account registration needed'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeOnlineMatch && activeOnlineMatch.status === 'playing' && (
              <button
                type="button"
                onClick={onEnterOnlineMatch}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950"
              >
                <Play className="h-3.5 w-3.5" /> Resume Online Match
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNameModal}
              className="rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[#8B5CF6]"
            >
              {profile ? 'Change Name' : 'Set Name'}
            </button>
            {profile && (
              <button
                type="button"
                onClick={() => onOpenProfile(profile.username)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
              >
                <Trophy className="h-3.5 w-3.5" /> Full Profile
              </button>
            )}
          </div>
        </div>

        {recentMatches.length > 0 && (
          <div className="mt-3.5 grid gap-2 border-t border-[var(--pc-border)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
            {recentMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => (m.status === 'finished' ? onOpenReplay(m.id) : void loadMatch(m.id).then((ok) => ok && onEnterOnlineMatch()))}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3 py-2 text-left transition hover:border-[#8B5CF6]/50"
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

      <MatchConfigDialog
        open={configMode !== null}
        mode={configMode}
        onClose={() => setConfigMode(null)}
        onStart={(cfg) => void handleConfigStart(cfg)}
      />
    </div>
  );
};
