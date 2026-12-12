import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Bot,
  Eye,
  Grid3X3,
  History,
  KeyRound,
  Loader2,
  Lock,
  Palette,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Sliders,
  Swords,
  Trophy,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AI_DIFFICULTIES } from '../ai/types';
import type { AIDifficulty } from '../ai/types';
import type { BoardSize } from '../game-engine/types';
import { TIME_CONTROLS, useGameStore } from '../stores/useGameStore';
import type { TimeControl } from '../stores/useGameStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useOnlineStore } from '../stores/useOnlineStore';
import { usePwaStore } from '../stores/usePwaStore';

interface LobbyPageProps {
  onEnterOfflineMatch: () => void;
  onEnterOnlineMatch: (matchId: string) => void;
  onEnterRoom: () => void;
  onOpenTutorial: () => void;
  onOpenSettings: () => void;
  onOpenAuth: (tab?: 'login' | 'register') => void;
  onOpenPuzzles?: () => void;
  onOpenLeaderboard?: () => void;
  onOpenTournaments?: () => void;
  onOpenProfile?: (username: string) => void;
  onOpenReplay?: (matchId: string) => void;
}

export const LobbyPage: React.FC<LobbyPageProps> = ({
  onEnterOfflineMatch,
  onEnterOnlineMatch,
  onEnterRoom,
  onOpenTutorial,
  onOpenSettings,
  onOpenAuth,
  onOpenPuzzles,
  onOpenLeaderboard,
  onOpenTournaments,
  onOpenProfile,
  onOpenReplay,
}) => {
  const { startMatch, savedGameMeta, checkSavedGame, resumeSavedGame, discardSavedGame } = useGameStore();
  const profile = useAuthStore((s) => s.profile);
  const isOnline = usePwaStore((s) => s.isOnline);

  const {
    backendOnline,
    lobby,
    leaderboard,
    history,
    ticket,
    errorToast,
    fetchLobby,
    fetchLeaderboard,
    fetchHistory,
    startQueue,
    pollQueue,
    cancelQueue,
    createPrivateRoom,
    joinRoomByCode,
    loadMatch,
    clearError,
  } = useOnlineStore();

  const onlineReady = isOnline && backendOnline;

  const [selectedAI, setSelectedAI] = useState<AIDifficulty>('casual');
  const [selectedTime, setSelectedTime] = useState<TimeControl>(TIME_CONTROLS[2]); // 5+3 default
  const [customBoardSize, setCustomBoardSize] = useState<BoardSize>(9);
  const [customWalls, setCustomWalls] = useState<number>(10);
  const [showCustom, setShowCustom] = useState(false);
  const [fourPlayerWalls, setFourPlayerWalls] = useState<number>(5);
  const [fourPlayerAiSlots, setFourPlayerAiSlots] = useState<boolean[]>([false, false, true, true]);
  const [roomCodeInput, setRoomCodeInput] = useState('');

  // Check for unfinished offline games in IndexedDB
  useEffect(() => {
    void checkSavedGame();
  }, [checkSavedGame]);

  // Initial fetch & adaptive lobby polling (every 4.5s while visible)
  useEffect(() => {
    if (!isOnline) return;
    void fetchLobby();
    void fetchLeaderboard();
    void fetchHistory();

    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchLobby();
      }
    }, 4500);
    return () => window.clearInterval(id);
  }, [fetchLobby, fetchLeaderboard, fetchHistory, profile?.id]);

  // Matchmaking queue polling (every 1.1s while searching)
  useEffect(() => {
    if (!ticket || ticket.status !== 'searching') return;
    const id = window.setInterval(async () => {
      const matchId = await pollQueue();
      if (matchId) onEnterOnlineMatch(matchId);
    }, 1100);
    return () => window.clearInterval(id);
  }, [ticket, pollQueue, onEnterOnlineMatch]);

  const handleQuickPlay = async () => {
    const ok = await startQueue(
      'quick',
      selectedTime.initialSeconds || 300,
      selectedTime.incrementSeconds
    );
    if (ok) {
      const match = useOnlineStore.getState().match;
      if (match) onEnterOnlineMatch(match.id);
    }
  };

  const handleRankedPlay = async () => {
    if (!profile || profile.is_guest) {
      onOpenAuth('register');
      return;
    }
    const ok = await startQueue(
      'ranked',
      selectedTime.initialSeconds || 300,
      selectedTime.incrementSeconds
    );
    if (ok) {
      const match = useOnlineStore.getState().match;
      if (match) onEnterOnlineMatch(match.id);
    }
  };

  const handleCreateFriendRoom = async () => {
    const room = await createPrivateRoom({
      mode: 'friend',
      board_size: 9,
      walls_per_player: 10,
      time_control_sec: selectedTime.initialSeconds,
      increment_sec: selectedTime.incrementSeconds,
      is_public: false,
    });
    if (room) onEnterRoom();
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    const room = await joinRoomByCode(roomCodeInput);
    if (room) {
      setRoomCodeInput('');
      onEnterRoom();
    }
  };

  const handleSpectate = async (matchId: string) => {
    const ok = await loadMatch(matchId);
    if (ok) onEnterOnlineMatch(matchId);
  };

  const launchComputer = (difficulty = selectedAI) => {
    startMatch({
      mode: 'computer',
      boardSize: 9,
      wallsPerPlayer: 10,
      aiDifficulty: difficulty,
      timeControl: selectedTime,
    });
    onEnterOfflineMatch();
  };

  const launchLocal = () => {
    startMatch({
      mode: 'local',
      boardSize: 9,
      wallsPerPlayer: 10,
      timeControl: selectedTime,
      player1Name: 'Player 1',
      player2Name: 'Player 2',
    });
    onEnterOfflineMatch();
  };

  const launchCustom = (vsAI: boolean) => {
    startMatch({
      mode: vsAI ? 'computer' : 'local',
      boardSize: customBoardSize,
      wallsPerPlayer: customWalls,
      aiDifficulty: selectedAI,
      timeControl: selectedTime,
      player1Name: vsAI ? 'You' : 'Player 1',
      player2Name: vsAI ? `PathBot · ${selectedAI}` : 'Player 2',
    });
    onEnterOfflineMatch();
  };

  const launchLocalFourPlayer = () => {
    startMatch({
      mode: 'local_4p',
      playerCount: 4,
      boardSize: 9,
      wallsPerPlayer: fourPlayerWalls,
      aiDifficulty: selectedAI,
      aiSlots: fourPlayerAiSlots,
      timeControl: selectedTime,
    });
    onEnterOfflineMatch();
  };

  const handleFourPlayerQueue = async () => {
    const ok = await startQueue(
      'four_player',
      selectedTime.initialSeconds || 300,
      selectedTime.incrementSeconds
    );
    if (ok) {
      const match = useOnlineStore.getState().match;
      if (match) onEnterOnlineMatch(match.id);
    }
  };

  const handleCreateFourPlayerRoom = async () => {
    const room = await createPrivateRoom({
      mode: 'four_player',
      player_count: 4,
      board_size: 9,
      walls_per_player: fourPlayerWalls,
      time_control_sec: selectedTime.initialSeconds,
      increment_sec: selectedTime.incrementSeconds,
      is_public: false,
    });
    if (room) onEnterRoom();
  };

  const handleResumeSaved = async () => {
    const ok = await resumeSavedGame();
    if (ok) onEnterOfflineMatch();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24 lg:pb-10">
      {/* Offline Connectivity Notice */}
      {!isOnline && (
        <div
          data-testid="lobby-offline-banner"
          className="flex items-center gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
          Offline Mode — Online multiplayer, rankings, and tournaments require internet. Computer AI (5 levels), Local 2P, Local 4P, and cached Puzzles are ready to play.
        </div>
      )}

      {/* Resume Saved Offline Game Banner */}
      {savedGameMeta && (
        <div
          data-testid="saved-offline-game-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-5 py-3.5"
        >
          <div className="flex items-center gap-3">
            <RotateCcw className="h-4 w-4 text-[#22D3EE]" />
            <div>
              <div className="text-xs font-extrabold text-[var(--pc-text)]">
                Unfinished Offline Match Saved ({savedGameMeta.playerCount}P · {savedGameMeta.ply} plies)
              </div>
              <div className="text-[11px] text-[var(--pc-text-muted)]">
                Stored locally in IndexedDB — resume right where you left off.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void discardSavedGame()}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              Discard
            </button>
            <button
              type="button"
              data-testid="resume-offline-game-btn"
              onClick={() => void handleResumeSaved()}
              className="rounded-xl bg-[#22D3EE] px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:brightness-110"
            >
              Resume Match
            </button>
          </div>
        </div>
      )}
      {/* Error banner */}
      {errorToast && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-red-500/40 bg-red-500/15 px-4 py-3 text-xs font-medium text-red-200"
        >
          <span>{errorToast}</span>
          <button type="button" onClick={clearError} className="opacity-80 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Active Matchmaking Search Banner */}
      {ticket && ticket.status === 'searching' && (
        <div
          data-testid="matchmaking-searching-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 px-5 py-4"
        >
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-[#A78BFA]" />
            <div>
              <div className="text-sm font-bold text-[var(--pc-text)]">
                Searching for {ticket.mode === 'ranked' ? 'Ranked' : 'Quick Play'} opponent…
              </div>
              <div className="text-xs text-[var(--pc-text-muted)]">
                {Math.floor(ticket.time_control_sec / 60)}+{ticket.increment_sec} · 9×9 Standard
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void cancelQueue()}
            className="rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-4 py-2 text-xs font-bold text-[var(--pc-text)] hover:border-red-400"
          >
            Cancel Search
          </button>
        </div>
      )}

      {/* Hero Arena Card */}
      <section className="relative overflow-hidden rounded-3xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#8B5CF6]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#22D3EE]/10 blur-3xl"
        />

        <div className="relative z-10 flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="online-player-count"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pc-border)] bg-[var(--pc-bg)]/70 px-3 py-1 text-xs font-semibold text-[var(--pc-text-muted)]"
                >
                  {backendOnline ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                      <span className="font-mono-num text-[var(--pc-text)]">
                        {lobby?.online_players ?? 0}
                      </span>{' '}
                      online ·{' '}
                      <span className="font-mono-num text-[var(--pc-text)]">
                        {lobby?.active_matches_count ?? 0}
                      </span>{' '}
                      in game
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                      Offline Mode (Computer & Local ready)
                    </>
                  )}
                </span>
              </div>
              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[var(--pc-text)] sm:text-4xl">
                Play{' '}
                <span className="bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] bg-clip-text text-transparent">
                  PathClash
                </span>
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-[var(--pc-text-muted)]">
                Every move matters. Outrace your opponent across the 9×9 grid and place barricades with surgical timing — without sealing their last route.
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenTutorial}
              className="inline-flex items-center gap-2 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3.5 py-2 text-xs font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE]/20"
            >
              <BookOpen className="h-4 w-4" />
              Learn in 60s
            </button>
          </div>

          {/* Primary Online CTAs */}
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              data-testid="quick-play-btn"
              disabled={!backendOnline || Boolean(ticket)}
              onClick={() => void handleQuickPlay()}
              className="group flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#8B5CF6] to-[#6D28D9] px-5 py-4 text-left text-white shadow-[0_8px_30px_rgba(139,92,246,0.28)] transition hover:brightness-110 disabled:opacity-50"
            >
              <div>
                <div className="flex items-center gap-2 text-base font-extrabold">
                  <Play className="h-4 w-4 fill-current" />
                  Quick Play
                </div>
                <div className="mt-0.5 text-xs text-violet-100/90">
                  Instant casual pairing · Guest or account · {selectedTime.label}
                </div>
              </div>
              <Swords className="h-6 w-6 opacity-85 transition group-hover:scale-110" />
            </button>

            <button
              type="button"
              data-testid="ranked-play-btn"
              disabled={!backendOnline || Boolean(ticket)}
              onClick={() => void handleRankedPlay()}
              className="group flex items-center justify-between rounded-2xl border border-[#22C55E]/40 bg-[#22C55E]/12 px-5 py-4 text-left transition hover:bg-[#22C55E]/20 disabled:opacity-50"
            >
              <div>
                <div className="flex items-center gap-2 text-base font-extrabold text-[var(--pc-text)]">
                  <Trophy className="h-4 w-4 text-[#22C55E]" />
                  Ranked Arena
                  {(!profile || profile.is_guest) && (
                    <Lock className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
                  )}
                </div>
                <div className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                  {profile && !profile.is_guest
                    ? `Elo ${profile.elo_rating} · Server-authoritative rating match`
                    : 'Sign up free to play rated matches & climb the leaderboard'}
                </div>
              </div>
              <span className="rounded-lg bg-[#22C55E]/20 px-2.5 py-1 text-xs font-bold text-[#22C55E]">
                Elo
              </span>
            </button>
          </div>

          {/* 4-Card Secondary Mode Grid */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              data-testid="create-friend-room-btn"
              disabled={!backendOnline}
              onClick={() => void handleCreateFriendRoom()}
              className="flex flex-col justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)]/70 p-4 text-left transition hover:border-[#22D3EE]/60 disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <Users className="h-4 w-4 text-[#22D3EE]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#22D3EE]">
                  Invite Link
                </span>
              </div>
              <div className="mt-3">
                <div className="text-sm font-bold text-[var(--pc-text)]">Play with Friends</div>
                <div className="text-xs text-[var(--pc-text-muted)]">Private room & 6-char code</div>
              </div>
            </button>

            <button
              type="button"
              data-testid="play-computer-btn"
              onClick={() => launchComputer(selectedAI)}
              className="flex flex-col justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)]/70 p-4 text-left transition hover:border-[#8B5CF6]/60"
            >
              <div className="flex items-center justify-between">
                <Bot className="h-4 w-4 text-[#8B5CF6]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#A78BFA]">
                  5 Levels
                </span>
              </div>
              <div className="mt-3">
                <div className="text-sm font-bold text-[var(--pc-text)]">vs Computer</div>
                <div className="text-xs text-[var(--pc-text-muted)]">
                  PathBot ({selectedAI}) · Offline
                </div>
              </div>
            </button>

            <button
              type="button"
              data-testid="play-local-btn"
              onClick={launchLocal}
              className="flex flex-col justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)]/70 p-4 text-left transition hover:border-[var(--pc-border-strong)]"
            >
              <div className="flex items-center justify-between">
                <Grid3X3 className="h-4 w-4 text-[#F8FAFC]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                  Pass & Play
                </span>
              </div>
              <div className="mt-3">
                <div className="text-sm font-bold text-[var(--pc-text)]">Local Multiplayer</div>
                <div className="text-xs text-[var(--pc-text-muted)]">2 players on one device</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setShowCustom((v) => !v)}
              className="flex flex-col justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)]/70 p-4 text-left transition hover:border-[#8B5CF6]/50"
            >
              <div className="flex items-center justify-between">
                <Sliders className="h-4 w-4 text-[#8B5CF6]" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#A78BFA]">
                  7×7 / 11×11
                </span>
              </div>
              <div className="mt-3">
                <div className="text-sm font-bold text-[var(--pc-text)]">Custom Studio</div>
                <div className="text-xs text-[var(--pc-text-muted)]">Board size & wall counts</div>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Expandable Custom Game Builder */}
      {showCustom && (
        <section className="rounded-2xl border border-[#8B5CF6]/40 bg-[var(--pc-surface)] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
              <Grid3X3 className="h-4 w-4 text-[#8B5CF6]" />
              Custom Variant Setup (Unranked)
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22D3EE] hover:underline"
            >
              <Palette className="h-3.5 w-3.5" /> Board Themes
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-semibold text-[var(--pc-text-muted)]">Board Size</label>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {([7, 9, 11] as BoardSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setCustomBoardSize(sz);
                      setCustomWalls(sz === 7 ? 8 : sz === 11 ? 12 : 10);
                    }}
                    className={`rounded-lg border py-2 text-xs font-bold ${
                      customBoardSize === sz
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/60 text-[var(--pc-text-muted)]'
                    }`}
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--pc-text-muted)]">
                Walls Per Player:{' '}
                <span className="font-mono-num text-[var(--pc-text)]">{customWalls}</span>
              </label>
              <input
                type="range"
                min={2}
                max={16}
                value={customWalls}
                onChange={(e) => setCustomWalls(Number(e.target.value))}
                className="mt-3 w-full accent-[#8B5CF6]"
              />
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => launchCustom(true)}
                className="flex-1 rounded-xl bg-[#8B5CF6] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                Start vs Bot
              </button>
              <button
                type="button"
                onClick={() => launchCustom(false)}
                className="flex-1 rounded-xl border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] px-3 py-2.5 text-xs font-bold text-[var(--pc-text)]"
              >
                Start Local
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Four-Player Arena & Free-Entry Tournaments Strip */}
      <section
        data-testid="four-player-arena-section"
        className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pc-border)] pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                4-Player Arena
              </span>
              <h2 className="text-sm font-extrabold text-[var(--pc-text)]">
                Four-Edge Tactical Showdown
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
              South, North, West, and East race across the 9×9 grid with {fourPlayerWalls} walls each. Play online or locally with optional AI bots.
            </p>
          </div>
          {onOpenTournaments && (
            <button
              type="button"
              data-testid="lobby-open-tournaments-btn"
              onClick={onOpenTournaments}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3.5 py-2 text-xs font-bold text-[#A78BFA] hover:bg-[#8B5CF6]/25"
            >
              <Award className="h-4 w-4" /> Free-Entry Tournaments
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
          {/* Local 4P Configurator with AI Bot Slots */}
          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--pc-text)]">
                Local 4-Player Slots &amp; Wall Inventory
              </span>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-[var(--pc-text-muted)]">
                Walls:
                <select
                  value={fourPlayerWalls}
                  onChange={(e) => setFourPlayerWalls(Number(e.target.value))}
                  className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2 py-1 font-mono-num text-xs font-bold text-[var(--pc-text)]"
                >
                  {[3, 4, 5, 6, 7, 8].map((w) => (
                    <option key={w} value={w}>
                      {w} walls
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['South', 'North', 'West', 'East'] as const).map((edge, idx) => {
                const colors = ['#8B5CF6', '#22D3EE', '#F59E0B', '#F43F5E'];
                const isBot = fourPlayerAiSlots[idx];
                return (
                  <button
                    key={edge}
                    type="button"
                    disabled={idx === 0}
                    onClick={() =>
                      setFourPlayerAiSlots((prev) =>
                        prev.map((v, i) => (i === idx ? !v : v))
                      )
                    }
                    className={`flex flex-col rounded-xl border p-2.5 text-left transition ${
                      isBot
                        ? 'border-[#8B5CF6]/50 bg-[#8B5CF6]/15'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface)]'
                    } ${idx === 0 ? 'cursor-default opacity-90' : 'hover:border-[#22D3EE]/50'}`}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--pc-text)]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: colors[idx] }}
                      />
                      {edge}
                    </span>
                    <span className="mt-1 text-[10px] font-semibold text-[var(--pc-text-muted)]">
                      {idx === 0 ? 'Human (P1)' : isBot ? 'AI Bot' : 'Human'}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="launch-local-4p-btn"
              onClick={launchLocalFourPlayer}
              className="mt-3 w-full rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] py-2.5 text-xs font-extrabold text-slate-950 transition hover:brightness-110"
            >
              Launch Local 4-Player Match (Offline Ready)
            </button>
          </div>

          {/* Online 4P Queue & Private Room */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-4">
            <div>
              <div className="text-xs font-bold text-[var(--pc-text)]">Online 4-Player Arena</div>
              <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                Server-authoritative 4-player turn rotation, elimination handling, spectators, and replay support.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <button
                type="button"
                data-testid="four-player-queue-btn"
                disabled={!onlineReady || Boolean(ticket)}
                onClick={() => void handleFourPlayerQueue()}
                className="w-full rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/15 py-2.5 text-xs font-bold text-[#22D3EE] hover:bg-[#22D3EE]/25 disabled:opacity-40"
              >
                Join 4P Casual Queue
              </button>
              <button
                type="button"
                data-testid="create-4p-room-btn"
                disabled={!onlineReady}
                onClick={() => void handleCreateFourPlayerRoom()}
                className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2.5 text-xs font-bold text-[var(--pc-text)] hover:border-[#8B5CF6]/50 disabled:opacity-40"
              >
                Create 4P Private Room
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Lobby (Join by Code + Open Rooms) & Live Spectator Matches */}
      <section className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
              <KeyRound className="h-4 w-4 text-[#22D3EE]" />
              Live Lobby & Private Rooms
            </h2>
            <button
              type="button"
              disabled={!backendOnline}
              onClick={() => void handleCreateFriendRoom()}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#A78BFA] hover:underline disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" /> Create Room
            </button>
          </div>

          {/* Join by Code Form */}
          <form onSubmit={handleJoinCode} className="flex gap-2">
            <input
              type="text"
              data-testid="join-room-code-input"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter 6-character room code"
              maxLength={8}
              className="font-mono-num flex-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/70 px-3.5 py-2 text-xs font-semibold tracking-wider text-[var(--pc-text)] uppercase outline-none focus:border-[#22D3EE]"
            />
            <button
              type="submit"
              data-testid="join-room-submit-btn"
              disabled={!backendOnline || !roomCodeInput.trim()}
              className="rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:brightness-110 disabled:opacity-40"
            >
              Join
            </button>
          </form>

          {/* Open Public Rooms */}
          <div className="mt-4">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
              Open Public Rooms ({lobby?.open_rooms.length ?? 0})
            </div>
            {!lobby || lobby.open_rooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/30 py-6 text-center text-xs text-[var(--pc-text-muted)]">
                No open public rooms right now. Start Quick Play or create a private room above.
              </div>
            ) : (
              <div className="space-y-2">
                {lobby.open_rooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-bold text-[var(--pc-text)]">
                        {r.host_username} ·{' '}
                        <span className="font-mono-num text-[#22D3EE]">{r.code}</span>
                      </div>
                      <div className="text-[11px] text-[var(--pc-text-muted)]">
                        {r.board_size}×{r.board_size} · {r.participants.length}/2 players
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const joined = await joinRoomByCode(r.code);
                        if (joined) onEnterRoom();
                      }}
                      className="rounded-lg bg-[#8B5CF6] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Join
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Spectator Matches */}
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
              <Radio className="h-4 w-4 text-[#22C55E]" />
              Watch Live Matches
            </h2>
            <span className="font-mono-num text-xs text-[var(--pc-text-muted)]">
              {lobby?.live_matches.length ?? 0} live
            </span>
          </div>

          {!lobby || lobby.live_matches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/30 py-9 text-center text-xs text-[var(--pc-text-muted)]">
              No live matches in progress right now.
            </div>
          ) : (
            <div className="space-y-2">
              {lobby.live_matches.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                      {m.players[0].display_name} vs {m.players[1].display_name}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                      {m.mode} · {m.board_size}×{m.board_size} · ply {m.ply}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSpectate(m.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-2.5 py-1.5 text-xs font-bold text-[#22D3EE] hover:bg-[#22D3EE]/20"
                  >
                    <Eye className="h-3.5 w-3.5" /> Watch
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* AI Difficulty & Time Control Picker */}
      <section className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--pc-text)]">Computer AI Levels</h2>
            <span className="text-xs text-[var(--pc-text-muted)]">Web Worker engine</span>
          </div>
          <div className="grid gap-2 sm:grid-cols-5">
            {AI_DIFFICULTIES.map((diff) => {
              const active = selectedAI === diff.id;
              return (
                <button
                  key={diff.id}
                  type="button"
                  onClick={() => setSelectedAI(diff.id)}
                  className={`flex flex-col rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/50 hover:border-[var(--pc-border-strong)]'
                  }`}
                >
                  <span className="font-mono-num text-[10px] font-bold text-[#22D3EE]">
                    LVL {diff.level} · ~{diff.eloEstimate}
                  </span>
                  <span className="mt-0.5 text-xs font-bold text-[var(--pc-text)]">{diff.label}</span>
                  <span className="mt-1 text-[10px] leading-snug text-[var(--pc-text-muted)]">
                    {diff.tagline}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--pc-text)]">Time Control</h2>
            <span className="text-xs text-[var(--pc-text-muted)]">Fischer increment</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {TIME_CONTROLS.map((tc) => {
              const active = selectedTime.id === tc.id;
              return (
                <button
                  key={tc.id}
                  type="button"
                  onClick={() => setSelectedTime(tc)}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                    active
                      ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/50 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {tc.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Leaderboard Preview & Recent Personal Matches */}
      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
              <Trophy className="h-4 w-4 text-[#22C55E]" />
              Top Ranked Players
            </h2>
            <div className="flex items-center gap-3">
              {onOpenPuzzles && (
                <button
                  type="button"
                  onClick={onOpenPuzzles}
                  className="text-xs font-bold text-amber-300 hover:underline"
                >
                  Daily Puzzle →
                </button>
              )}
              {onOpenLeaderboard && (
                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  className="text-xs font-bold text-[#22D3EE] hover:underline"
                >
                  Full Board
                </button>
              )}
            </div>
          </div>
          {leaderboard.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/30 py-6 text-center text-xs text-[var(--pc-text-muted)]">
              No ranked players yet. Register an account to claim #1.
            </div>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.slice(0, 6).map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenProfile?.(p.username)}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/40 px-3 py-2 text-left text-xs transition hover:border-[#8B5CF6]/50"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num w-5 font-bold text-[var(--pc-text-muted)]">
                      #{idx + 1}
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: p.avatar_color }}
                    />
                    <span className="font-semibold text-[var(--pc-text)]">{p.display_name}</span>
                  </div>
                  <div className="font-mono-num flex items-center gap-3">
                    <span className="text-[11px] text-[var(--pc-text-muted)]">
                      {p.wins}W-{p.losses}L
                    </span>
                    <span className="font-bold text-[#22C55E]">{p.elo_rating}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
              <History className="h-4 w-4 text-[#8B5CF6]" />
              Recent Personal Matches
            </h2>
            <span className="text-xs text-[var(--pc-text-muted)]">
              {profile ? profile.display_name : 'Sign in to sync'}
            </span>
          </div>
          {history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/30 py-6 text-center text-xs text-[var(--pc-text-muted)]">
              No online matches recorded yet.
            </div>
          ) : (
            <div className="space-y-1.5">
              {history.slice(0, 6).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    m.status === 'finished' && onOpenReplay
                      ? onOpenReplay(m.id)
                      : void handleSpectate(m.id)
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/40 px-3 py-2 text-left text-xs transition hover:border-[#8B5CF6]/50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--pc-text)]">
                      {m.players[0].display_name} vs {m.players[1].display_name}
                    </div>
                    <div className="text-[11px] text-[var(--pc-text-muted)]">
                      {m.mode} · {m.ply} plies · {m.status === 'playing' ? 'In Progress' : m.win_reason || 'Finished'}
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      m.status === 'playing'
                        ? 'bg-[#22D3EE]/15 text-[#22D3EE]'
                        : m.winner_id === profile?.id
                          ? 'bg-[#22C55E]/15 text-[#22C55E]'
                          : m.winner_id === null
                            ? 'bg-slate-500/20 text-slate-300'
                            : 'bg-red-500/15 text-red-300'
                    }`}
                  >
                    {m.status === 'playing'
                      ? 'Resume'
                      : m.winner_id === profile?.id
                        ? 'Win'
                        : m.winner_id === null
                          ? 'Draw'
                          : 'Loss'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
