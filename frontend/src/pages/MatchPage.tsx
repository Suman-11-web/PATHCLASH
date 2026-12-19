import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Handshake,
  History,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Settings,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { createInitialState, getAllShortestDistances } from '../game-engine';
import { detectOpening } from '../game-engine/openings';
import type { WallAnchor } from '../game-engine/boardGeometry';
import type { WallOrientation } from '../game-engine/types';
import { AmbientEmojiFlow, type AmbientReactionEvent } from '../components/AmbientEmojiFlow';
import { FloatingWallGhost } from '../components/FloatingWallGhost';
import { GameBoard } from '../components/GameBoard';
import { MatchEmoteBar } from '../components/MatchEmoteBar';
import { MatchResultModal, type MatchResultParticipant } from '../components/MatchResultModal';
import { PlayerCard } from '../components/PlayerCard';
import { soundManager } from '../services/sound';
import { useInventoryWallDrag } from '../hooks/useInventoryWallDrag';
import { api, type PlayerProfileDTO, type RatingChangeDTO, type ReplayBundleDTO } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useGameStore } from '../stores/useGameStore';
import { PAWN_COLOR_PRESETS, useSettingsStore } from '../stores/useSettingsStore';
import { BOARD_THEMES } from '../themes/boardThemes';

interface MatchPageProps {
  onBackToLobby: () => void;
  onOpenSettings: () => void;
  onOpenLocalReplay?: (bundle: ReplayBundleDTO, autoAnalyze?: boolean) => void;
}

export const MatchPage: React.FC<MatchPageProps> = ({
  onBackToLobby,
  onOpenSettings,
  onOpenLocalReplay,
}) => {
  const setup = useGameStore((s) => s.setup);
  const game = useGameStore((s) => s.game);
  const inputMode = useGameStore((s) => s.inputMode);
  const pendingWall = useGameStore((s) => s.pendingWall);
  const clocksMs = useGameStore((s) => s.clocksMs);
  const isAIThinking = useGameStore((s) => s.isAIThinking);
  const aiMeta = useGameStore((s) => s.aiMeta);
  const startedAtMs = useGameStore((s) => s.startedAtMs);
  const finishedAtMs = useGameStore((s) => s.finishedAtMs);
  const errorToast = useGameStore((s) => s.errorToast);
  const errorNonce = useGameStore((s) => s.errorNonce);
  const setInputMode = useGameStore((s) => s.setInputMode);
  const setPendingWall = useGameStore((s) => s.setPendingWall);
  const submitMove = useGameStore((s) => s.submitMove);
  const undo = useGameStore((s) => s.undo);
  const resign = useGameStore((s) => s.resign);
  const draw = useGameStore((s) => s.draw);
  const rematch = useGameStore((s) => s.rematch);
  const tickClock = useGameStore((s) => s.tickClock);
  const clearError = useGameStore((s) => s.clearError);

  const boardTheme = useSettingsStore((s) => s.boardTheme);
  const pawnColorPreset = useSettingsStore((s) => s.pawnColorPreset);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);
  const autoRotateLocal = useSettingsStore((s) => s.autoRotateLocal);
  const showShortestPath = useSettingsStore((s) => s.showShortestPath);
  const setShowShortestPath = useSettingsStore((s) => s.setShowShortestPath);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const animationIntensity = useSettingsStore((s) => s.animationIntensity);

  const [focusMode, setFocusMode] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultPlayCelebration, setResultPlayCelebration] = useState(false);
  const autoOpenedFinishRef = useRef<string | null>(null);
  const botSubmittedRef = useRef<string | null>(null);
  const [botRatingChanges, setBotRatingChanges] = useState<Record<string, RatingChangeDTO> | null>(null);
  const authToken = useAuthStore((s) => s.token);
  const authProfile = useAuthStore((s) => s.profile);
  const refreshProfile = useAuthStore((s) => s.refreshProfile);
  const [localReactions, setLocalReactions] = useState<AmbientReactionEvent[]>([]);
  const lastTickSecRef = useRef<number | null>(null);

  const handleLocalReaction = useCallback(
    (emoji: string, label = '') => {
      const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const dir: 'up' | 'down' =
        setup.mode === 'local' && game.currentPlayerIndex === 1 && !autoRotateLocal ? 'down' : 'up';
      setLocalReactions((prev) => [
        ...prev.slice(-14),
        { id, emoji, label, direction: dir },
      ]);
      if (setup.mode === 'computer' && Math.random() < 0.65) {
        const botReplies = ['🧠', '🔥', '👏', '⚡', '🎯'];
        const reply = botReplies[Math.floor(Math.random() * botReplies.length)];
        window.setTimeout(() => {
          setLocalReactions((prev) => [
            ...prev.slice(-14),
            {
              id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              emoji: reply,
              direction: 'down',
            },
          ]);
        }, 700);
      }
    },
    [setup.mode, game.currentPlayerIndex, autoRotateLocal]
  );

  const noMotion = reducedMotion || animationIntensity === 'off';
  const theme = BOARD_THEMES[boardTheme];
  const seatColors = PAWN_COLOR_PRESETS[pawnColorPreset]?.colors ?? [
    theme.p1Color,
    theme.p2Color,
    '#F59E0B',
    '#F43F5E',
  ];
  const isFourPlayer = game.players.length === 4;
  const hasClock = setup.timeControl.initialSeconds > 0;
  const isFinished = game.status === 'finished';

  const currentPlayer = game.players[game.currentPlayerIndex];
  const currentPlayerColor = seatColors[game.currentPlayerIndex] ?? theme.p1Color;
  const canPlaceWall =
    game.status === 'playing' && !isAIThinking && (currentPlayer?.wallsRemaining ?? 0) > 0;

  const handleTapWallControl = useCallback(
    (orientation: WallOrientation) => {
      if (!canPlaceWall) return;
      const targetMode = orientation === 'H' ? 'wall_H' : 'wall_V';
      setInputMode(inputMode === targetMode ? 'pawn' : targetMode);
    },
    [canPlaceWall, inputMode, setInputMode]
  );

  const { externalWallDrag, startWallDrag } = useInventoryWallDrag({
    defaultOrientation: inputMode === 'wall_H' ? 'H' : inputMode === 'wall_V' ? 'V' : null,
    disabled: !canPlaceWall,
    onTapOrientation: handleTapWallControl,
  });

  // Immediate commit on drag release — ZERO confirmation panel
  const handleExternalWallDrop = useCallback(
    (wall: WallAnchor | null) => {
      if (!wall) return;
      submitMove({ type: 'wall', wall });
    },
    [submitMove]
  );

  const toggleFullscreen = () => {
    setFocusMode((prev) => !prev);
    if (typeof document !== 'undefined') {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        void document.exitFullscreen?.().catch(() => {});
      }
    }
  };

  // Live clock tick + subtle low-time audio pulse under 10s
  useEffect(() => {
    if (!hasClock || game.status !== 'playing') return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      tickClock(now - last);
      last = now;
    }, 100);
    return () => window.clearInterval(timer);
  }, [hasClock, game.status, tickClock]);

  const activeTickMs = clocksMs[game.currentPlayerIndex] ?? 0;
  useEffect(() => {
    if (!hasClock || game.status !== 'playing' || game.ply === 0) {
      lastTickSecRef.current = null;
      return;
    }
    if (activeTickMs > 0 && activeTickMs <= 10_000) {
      const sec = Math.ceil(activeTickMs / 1000);
      if (lastTickSecRef.current !== sec) {
        lastTickSecRef.current = sec;
        soundManager.play('tick');
      }
    } else {
      lastTickSecRef.current = null;
    }
  }, [hasClock, game.status, game.ply, activeTickMs]);

  // Auto-dismiss error toast
  useEffect(() => {
    if (!errorToast) return;
    const t = window.setTimeout(() => clearError(), 2800);
    return () => window.clearTimeout(t);
  }, [errorToast, errorNonce, clearError]);

  const distances = useMemo(() => getAllShortestDistances(game), [game]);
  const detectedOpening = useMemo(() => detectOpening(game), [game]);

  const rotated =
    setup.mode === 'local' && autoRotateLocal && game.currentPlayerIndex === 1;

  const topPlayerIdx = rotated ? 0 : 1;
  const bottomPlayerIdx = rotated ? 1 : 0;

  const movePairs = useMemo(() => {
    const pairs: Array<{ turn: number; p1?: string; p2?: string }> = [];
    for (let i = 0; i < game.moveHistory.length; i += 2) {
      pairs.push({
        turn: Math.floor(i / 2) + 1,
        p1: game.moveHistory[i]?.notation,
        p2: game.moveHistory[i + 1]?.notation,
      });
    }
    return pairs;
  }, [game.moveHistory]);

  const finishKey = `${startedAtMs}:${finishedAtMs ?? ''}`;

  // Automatically open MatchResultModal strictly once per completed local match
  // and submit Ranked PathBot Gauntlet results to the backend for registered players
  useEffect(() => {
    if (!isFinished) {
      setResultModalOpen(false);
      setResultPlayCelebration(false);
      setBotRatingChanges(null);
      return;
    }
    if (autoOpenedFinishRef.current !== finishKey) {
      autoOpenedFinishRef.current = finishKey;
      setResultPlayCelebration(true);
      setResultModalOpen(true);
    }
    if (
      setup.mode === 'computer' &&
      authToken &&
      authProfile &&
      !authProfile.is_guest &&
      botSubmittedRef.current !== finishKey
    ) {
      botSubmittedRef.current = finishKey;
      const outcome: 'win' | 'loss' | 'draw' =
        game.winnerId === 0 ? 'win' : game.winnerId === 1 ? 'loss' : 'draw';
      const wallsRem = game.players[0]?.wallsRemaining ?? 0;
      api
        .submitBotMatchResult(
          {
            match_client_id: `bot-${finishKey}`,
            difficulty: setup.aiDifficulty,
            personality: setup.aiPersonality ?? 'balanced',
            result: outcome,
            ply: game.ply,
            walls_remaining: wallsRem,
            board_size: setup.boardSize,
          },
          authToken
        )
        .then((res) => {
          setBotRatingChanges({ '0': res.rating_change });
          void refreshProfile();
        })
        .catch(() => {
          // Offline or below minimum ply — stay non-blocking
        });
    }
  }, [
    isFinished,
    finishKey,
    setup.mode,
    setup.aiDifficulty,
    setup.aiPersonality,
    setup.boardSize,
    authToken,
    authProfile,
    game.winnerId,
    game.ply,
    game.players,
    refreshProfile,
  ]);

  const buildLocalReplayBundle = useCallback((): ReplayBundleDTO => {
    const initialState = createInitialState({
      boardSize: setup.boardSize,
      wallsPerPlayer: setup.wallsPerPlayer,
      playerCount: isFourPlayer ? 4 : 2,
      playerNames: game.players.map((p) => p.name),
    });
    const players: PlayerProfileDTO[] = game.players.map((p, idx) => ({
      id: idx + 1,
      username: p.name.toLowerCase().replace(/\s+/g, '_') || `player_${idx + 1}`,
      display_name: p.name,
      is_guest: true,
      avatar_color: seatColors[idx] ?? '#8B5CF6',
      elo_rating: 1200,
      peak_rating: 1200,
      wins: 0,
      losses: 0,
      draws: 0,
    }));
    return {
      id: `local-${startedAtMs}`,
      mode: isFourPlayer ? 'four_player' : 'quick',
      player_count: game.players.length,
      status: game.status,
      board_size: setup.boardSize,
      walls_per_player: setup.wallsPerPlayer,
      time_control_sec: setup.timeControl.initialSeconds,
      increment_sec: setup.timeControl.incrementSeconds,
      is_public_replay: false,
      can_toggle_privacy: false,
      players,
      winner_seat: game.winnerId,
      win_reason: game.winReason ?? null,
      initial_state: initialState,
      moves: game.moveHistory,
      total_plies: game.moveHistory.length,
      created_at: new Date(startedAtMs).toISOString(),
      finished_at: finishedAtMs ? new Date(finishedAtMs).toISOString() : null,
    };
  }, [setup, isFourPlayer, game, seatColors, startedAtMs, finishedAtMs]);

  const resultParticipants: MatchResultParticipant[] = useMemo(
    () =>
      game.players.map((pl, idx) => ({
        seat: idx,
        name: pl.name,
        avatarColor: seatColors[idx] ?? '#8B5CF6',
        wallsUsed: Math.max(0, setup.wallsPerPlayer - pl.wallsRemaining),
        wallsRemaining: pl.wallsRemaining,
        wallsTotal: setup.wallsPerPlayer,
        clockMs: clocksMs[idx],
        eliminated: Boolean(pl.eliminated),
        isAI: Boolean(pl.isAI),
        isViewer: setup.mode === 'computer' && idx === 0,
      })),
    [game.players, seatColors, setup.wallsPerPlayer, setup.mode, clocksMs]
  );

  const durationSec =
    finishedAtMs !== null && startedAtMs > 0
      ? Math.max(0, Math.round((finishedAtMs - startedAtMs) / 1000))
      : null;

  const modeLabel =
    setup.mode === 'computer'
      ? `vs PathBot (${setup.aiDifficulty})`
      : isFourPlayer
        ? '4-Player Local Arena'
        : 'Local 2-Player';

  const winner = game.winnerId !== null ? game.players[game.winnerId] : null;
  const activeClockMs = clocksMs[game.currentPlayerIndex] ?? 0;
  const isLowTime =
    hasClock &&
    game.status === 'playing' &&
    game.ply > 0 &&
    activeClockMs > 0 &&
    activeClockMs <= 30_000;

  const statusText = isFinished
    ? 'Match Complete'
    : isAIThinking
      ? `${currentPlayer?.name ?? 'PathBot'} thinking…`
      : inputMode === 'wall_H'
        ? 'Horizontal wall · tap gap'
        : inputMode === 'wall_V'
          ? 'Vertical wall · tap gap'
          : isLowTime
            ? `Low Time · ${currentPlayer?.name}'s Turn`
            : `${currentPlayer?.name}'s Turn`;

  const renderWallControls = (compact = false) => (
    <div className="space-y-1.5" data-testid={compact ? 'mobile-wall-controls' : 'desktop-wall-controls'}>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid={compact ? 'wall-control-h' : 'desktop-wall-control-h'}
          disabled={!canPlaceWall}
          onPointerDown={(e) => startWallDrag(e, 'H')}
          aria-pressed={inputMode === 'wall_H'}
          title="Tap to select or drag onto board (Shortcut: H)"
          className={`flex touch-none select-none cursor-grab items-center justify-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40 ${
            inputMode === 'wall_H'
              ? 'border-[#22D3EE] bg-[#22D3EE]/18 text-[var(--pc-text)] shadow-[0_0_16px_rgba(34,211,238,0.2)]'
              : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text)] hover:border-[#22D3EE]/50 hover:bg-[var(--pc-elevated)]'
          }`}
        >
          <span
            className="inline-block h-1.5 w-7 shrink-0 rounded-full"
            style={{ backgroundColor: inputMode === 'wall_H' ? '#22D3EE' : currentPlayerColor }}
          />
          <span>Horizontal</span>
        </button>

        <button
          type="button"
          data-testid={compact ? 'wall-control-v' : 'desktop-wall-control-v'}
          disabled={!canPlaceWall}
          onPointerDown={(e) => startWallDrag(e, 'V')}
          aria-pressed={inputMode === 'wall_V'}
          title="Tap to select or drag onto board (Shortcut: V)"
          className={`flex touch-none select-none cursor-grab items-center justify-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40 ${
            inputMode === 'wall_V'
              ? 'border-[#22D3EE] bg-[#22D3EE]/18 text-[var(--pc-text)] shadow-[0_0_16px_rgba(34,211,238,0.2)]'
              : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text)] hover:border-[#22D3EE]/50 hover:bg-[var(--pc-elevated)]'
          }`}
        >
          <span
            className="inline-block h-5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: inputMode === 'wall_V' ? '#22D3EE' : currentPlayerColor }}
          />
          <span>Vertical</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[1280px] flex-col justify-center gap-2 overflow-x-clip px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 lg:flex-row lg:items-center lg:gap-6 lg:py-3">
      <AmbientEmojiFlow events={localReactions} />
      {/* Center Gameplay Stage */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-2">
        {/* Mobile Minimal Header */}
        <div className="flex w-full max-w-[min(560px,100%)] items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Lobby
          </button>
          <span
            data-testid="mobile-turn-status"
            className={`truncate px-2 text-xs font-semibold ${
              isFinished
                ? 'text-emerald-400'
                : inputMode !== 'pawn'
                  ? 'text-[#22D3EE]'
                  : 'text-[var(--pc-text-muted)]'
            }`}
          >
            {statusText}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              data-testid="mobile-options-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Match options"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile More Drawer */}
        {mobileMenuOpen && (
          <div className="grid w-full max-w-[min(560px,100%)] grid-cols-2 gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2 lg:hidden">
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={() => {
                draw();
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)] disabled:opacity-40"
            >
              <Handshake className="h-3.5 w-3.5" /> Agree Draw
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSettings();
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)]"
            >
              <Settings className="h-3.5 w-3.5" /> Board Studio
            </button>
          </div>
        )}

        {/* Mobile Compact Side-by-Side Player Cards ABOVE Board (2-col for 2P, 2x2 for 4P) */}
        <div
          className="grid w-full max-w-[min(560px,100%)] grid-cols-2 gap-1.5 lg:hidden"
          data-testid="mobile-player-cards"
        >
          {isFourPlayer ? (
            game.players.map((pl, idx) => (
              <PlayerCard
                key={pl.id}
                player={pl}
                maxWalls={setup.wallsPerPlayer}
                isActive={game.status === 'playing' && game.currentPlayerIndex === idx}
                isWinner={game.winnerId === idx}
                isThinking={isAIThinking && game.currentPlayerIndex === idx}
                clockMs={clocksMs[idx] ?? 0}
                hasClock={hasClock}
                shortestDistance={
                  showShortestPath || game.status === 'finished' ? distances[idx] : undefined
                }
                color={seatColors[idx] ?? theme.p1Color}
                compact
              />
            ))
          ) : (
            <>
              <PlayerCard
                player={game.players[bottomPlayerIdx]}
                maxWalls={setup.wallsPerPlayer}
                isActive={game.status === 'playing' && game.currentPlayerIndex === bottomPlayerIdx}
                isWinner={game.winnerId === bottomPlayerIdx}
                isThinking={isAIThinking && bottomPlayerIdx === 1}
                clockMs={clocksMs[bottomPlayerIdx] ?? 0}
                hasClock={hasClock}
                shortestDistance={
                  showShortestPath || game.status === 'finished' ? distances[bottomPlayerIdx] : undefined
                }
                color={seatColors[bottomPlayerIdx] ?? theme.p1Color}
                compact
              />
              <PlayerCard
                player={game.players[topPlayerIdx]}
                maxWalls={setup.wallsPerPlayer}
                isActive={game.status === 'playing' && game.currentPlayerIndex === topPlayerIdx}
                isWinner={game.winnerId === topPlayerIdx}
                isThinking={isAIThinking && topPlayerIdx === 1}
                clockMs={clocksMs[topPlayerIdx] ?? 0}
                hasClock={hasClock}
                shortestDistance={
                  showShortestPath || game.status === 'finished' ? distances[topPlayerIdx] : undefined
                }
                color={seatColors[topPlayerIdx] ?? theme.p1Color}
                compact
              />
            </>
          )}
        </div>

        {/* Invalid Move Toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
              {errorToast}
            </span>
            <button type="button" onClick={clearError} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Compact Match Complete Banner when modal is dismissed */}
        {isFinished && !resultModalOpen && (
          <div
            data-testid="match-complete-banner"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>Match Complete{winner ? ` · ${winner.name} wins` : ' · Draw'}</span>
            </div>
            <button
              type="button"
              data-testid="view-results-btn"
              onClick={() => {
                setResultPlayCelebration(false);
                setResultModalOpen(true);
              }}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              View Results
            </button>
          </div>
        )}

        {/* Live Opening & Arcade Modifier Pills */}
        {(detectedOpening || (setup.arcadeModifier && setup.arcadeModifier !== 'standard')) && (
          <div className="flex w-full max-w-[min(560px,100%)] flex-wrap items-center justify-center gap-1.5">
            {detectedOpening && (
              <span
                data-testid="live-opening-badge"
                title={detectedOpening.description}
                className="inline-flex items-center gap-1 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#7C3AED] dark:text-[#C4B5FD]"
              >
                <span className="rounded bg-[#8B5CF6]/20 px-1 text-[9px] uppercase">{detectedOpening.badge}</span>
                <span>{detectedOpening.name}</span>
              </span>
            )}
            {setup.arcadeModifier === 'fog_of_war' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/12 px-2.5 py-0.5 text-[11px] font-bold text-cyan-600 dark:text-cyan-300">
                🌫️ Fog of War
              </span>
            )}
            {setup.arcadeModifier === 'fortress' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                🏰 Fortress (14W)
              </span>
            )}
          </div>
        )}

        {/* Centerpiece Interactive GameBoard */}
        <GameBoard
          game={game}
          inputMode={inputMode}
          pendingWall={pendingWall}
          onMove={submitMove}
          onSelectPendingWall={setPendingWall}
          onSetInputMode={setInputMode}
          onUndo={undo}
          disabled={isAIThinking || isFinished}
          rotated={rotated}
          errorNonce={errorNonce}
          highlightShortestPath={showShortestPath || game.status === 'finished'}
          externalWallDrag={externalWallDrag}
          onExternalWallDrop={handleExternalWallDrop}
          fogOfWar={setup.arcadeModifier === 'fog_of_war'}
          fogViewerSeat={0}
          className={
            focusMode
              ? 'max-w-[min(800px,calc(100dvh-48px))]'
              : 'max-w-[min(560px,calc(100dvh-235px))] lg:max-w-[min(720px,calc(100dvh-56px))]'
          }
        />

        {/* Mobile Wall Controls + Compact Match Actions BELOW Board */}
        <div className="w-full max-w-[min(560px,100%)] space-y-2 lg:hidden">
          {renderWallControls(true)}

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={game.moveHistory.length === 0 || isFinished}
              onClick={undo}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 text-[11px] font-semibold text-[var(--pc-text)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              onClick={() => setShowShortestPath(!showShortestPath)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[11px] font-semibold ${
                showShortestPath
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#A78BFA]'
                  : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" /> Hint
            </button>
            <button
              type="button"
              onClick={() => setMobileHistoryOpen((v) => !v)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 text-[11px] font-semibold text-[var(--pc-text-muted)]"
            >
              <History className="h-3.5 w-3.5" /> Moves
            </button>
            <button
              type="button"
              onClick={() => {
                if (isFinished) {
                  setResultPlayCelebration(false);
                  setResultModalOpen(true);
                } else {
                  setConfirmResignOpen(true);
                }
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 text-[11px] font-semibold text-[var(--pc-text-muted)]"
            >
              {isFinished ? (
                <>
                  <Trophy className="h-3.5 w-3.5 text-amber-300" /> Results
                </>
              ) : (
                <>
                  <Flag className="h-3.5 w-3.5 text-red-400" /> Resign
                </>
              )}
            </button>
          </div>

          <MatchEmoteBar onSend={handleLocalReaction} compact />

          {/* Optional Mobile Collapsible Move History */}
          {mobileHistoryOpen && (
            <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2">
              {game.moveHistory.length === 0 ? (
                <p className="py-3 text-center text-xs text-[var(--pc-text-muted)]">
                  No moves yet.
                </p>
              ) : (
                <div className="space-y-1">
                  {movePairs.map((pair) => (
                    <div
                      key={pair.turn}
                      className="font-mono-num grid grid-cols-[2rem_1fr_1fr] items-center rounded px-2 py-0.5 text-xs odd:bg-[var(--pc-bg)]/50"
                    >
                      <span className="text-[var(--pc-text-muted)]">{pair.turn}.</span>
                      <span className="font-semibold text-[var(--pc-text)]">{pair.p1 ?? ''}</span>
                      <span className="font-semibold text-[#22D3EE]">{pair.p2 ?? ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Compact Side Match Panel */}
      {focusMode ? (
        <button
          type="button"
          onClick={toggleFullscreen}
          className="fixed top-4 right-4 z-30 hidden items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-3 py-2 text-xs font-semibold text-[var(--pc-text)] shadow-lg backdrop-blur lg:inline-flex"
        >
          <Minimize2 className="h-3.5 w-3.5" /> Exit Focus
        </button>
      ) : (
        <aside className="relative z-10 hidden w-[336px] shrink-0 flex-col gap-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-3.5 lg:flex">
          {/* Panel Top Header */}
          <div className="flex items-center justify-between border-b border-[var(--pc-border)] pb-2.5">
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Lobby
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowShortestPath(!showShortestPath)}
                title="Toggle shortest-path hint"
                className={`rounded-lg p-1.5 transition ${
                  showShortestPath
                    ? 'bg-[#8B5CF6]/20 text-[#A78BFA]'
                    : 'text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]'
                }`}
              >
                <Compass className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                title="Focus / Fullscreen mode"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                title="Board Studio"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Concise Status Line */}
          <div
            data-testid="match-status-pill"
            className="flex items-center justify-between rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2.5 py-1.5 text-xs font-semibold"
          >
            <span className="inline-flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  isFinished
                    ? 'bg-emerald-400'
                    : isLowTime
                      ? 'bg-amber-400'
                      : isAIThinking && !noMotion
                        ? 'animate-pulse bg-[#22D3EE]'
                        : 'bg-[#8B5CF6]'
                }`}
              />
              <span data-testid="desktop-turn-status" className="text-[var(--pc-text)]">
                {statusText}
              </span>
            </span>
            <span className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
              {setup.boardSize}×{setup.boardSize} · {setup.timeControl.label}
            </span>
          </div>

          {/* Opponent Card (Top) or 4P Cards */}
          <div className="space-y-2" data-testid="match-player-cards">
            {isFourPlayer ? (
              <div className="grid grid-cols-2 gap-1.5">
                {game.players.map((pl, idx) => (
                  <PlayerCard
                    key={pl.id}
                    player={pl}
                    maxWalls={setup.wallsPerPlayer}
                    isActive={game.status === 'playing' && game.currentPlayerIndex === idx}
                    isWinner={game.winnerId === idx}
                    isThinking={isAIThinking && game.currentPlayerIndex === idx}
                    clockMs={clocksMs[idx] ?? 0}
                    hasClock={hasClock}
                    shortestDistance={
                      showShortestPath || game.status === 'finished' ? distances[idx] : undefined
                    }
                    color={seatColors[idx] ?? theme.p1Color}
                    compact
                  />
                ))}
              </div>
            ) : (
              <PlayerCard
                player={game.players[topPlayerIdx]}
                maxWalls={setup.wallsPerPlayer}
                isActive={game.status === 'playing' && game.currentPlayerIndex === topPlayerIdx}
                isWinner={game.winnerId === topPlayerIdx}
                isThinking={isAIThinking && topPlayerIdx === 1}
                clockMs={clocksMs[topPlayerIdx] ?? 0}
                hasClock={hasClock}
                shortestDistance={
                  showShortestPath || game.status === 'finished' ? distances[topPlayerIdx] : undefined
                }
                color={seatColors[topPlayerIdx] ?? theme.p1Color}
              />
            )}
          </div>

          {/* Scrollable Move History (Middle) */}
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => setDesktopHistoryOpen((o) => !o)}
              className="mb-1.5 flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              <span>Moves</span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                {game.ply} plies
                {desktopHistoryOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {desktopHistoryOpen && (
              <div className="h-44 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2">
                {game.moveHistory.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--pc-text-muted)]">
                    Click or drag your pawn to move, or hover a gap / drag a wall below.
                  </p>
                ) : isFourPlayer ? (
                  <div className="space-y-1">
                    {game.moveHistory.map((m) => (
                      <div
                        key={m.ply}
                        className="font-mono-num flex items-center justify-between rounded-md px-2 py-1 text-xs odd:bg-[var(--pc-surface)]/50"
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-5 text-[var(--pc-text-muted)]">{m.ply}.</span>
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: seatColors[m.playerId] ?? '#8B5CF6' }}
                          />
                          <span className="font-semibold text-[var(--pc-text)]">{m.notation}</span>
                        </span>
                        <span className="text-[10px] text-[var(--pc-text-muted)]">
                          {game.players[m.playerId]?.name}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-1">
                    {movePairs.map((pair) => (
                      <div
                        key={pair.turn}
                        className="font-mono-num grid grid-cols-[2.2rem_1fr_1fr] items-center rounded-md px-2 py-1 text-xs odd:bg-[var(--pc-surface)]/50"
                      >
                        <span className="text-[var(--pc-text-muted)]">{pair.turn}.</span>
                        <span className="font-semibold text-[var(--pc-text)]">{pair.p1 ?? ''}</span>
                        <span className="font-semibold text-[#22D3EE]">{pair.p2 ?? ''}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {setup.mode === 'computer' && aiMeta && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-2.5 py-1 text-[10px] text-[var(--pc-text-muted)]">
              <span>PathBot</span>
              <span className="font-mono-num">
                d{aiMeta.depth} · {aiMeta.nodes}n · {aiMeta.elapsedMs}ms
              </span>
            </div>
          )}

          {/* Local Player Card (Bottom, 2P) */}
          {!isFourPlayer && (
            <PlayerCard
              player={game.players[bottomPlayerIdx]}
              maxWalls={setup.wallsPerPlayer}
              isActive={game.status === 'playing' && game.currentPlayerIndex === bottomPlayerIdx}
              isWinner={game.winnerId === bottomPlayerIdx}
              isThinking={isAIThinking && bottomPlayerIdx === 1}
              clockMs={clocksMs[bottomPlayerIdx] ?? 0}
              hasClock={hasClock}
              shortestDistance={
                showShortestPath || game.status === 'finished' ? distances[bottomPlayerIdx] : undefined
              }
              color={seatColors[bottomPlayerIdx] ?? theme.p1Color}
            />
          )}

          {/* Only 2 Primary Wall Controls (Tap or Drag) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
              <span>Place Wall (Tap or Drag)</span>
              <span className="font-normal normal-case">H / V · R · Esc</span>
            </div>
            {renderWallControls(false)}
          </div>

          <MatchEmoteBar onSend={handleLocalReaction} compact />

          {/* Desktop Compact Match Actions */}
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={game.moveHistory.length === 0 || isFinished}
              onClick={undo}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-2 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[var(--pc-border-strong)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={draw}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-2 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[var(--pc-border-strong)] disabled:opacity-40"
            >
              <Handshake className="h-3.5 w-3.5" /> Draw
            </button>
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={() => setConfirmResignOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-40"
            >
              <Flag className="h-3.5 w-3.5" /> Resign
            </button>
          </div>
        </aside>
      )}

      {/* Floating pointer-following barricade ghost during wall drag */}
      <FloatingWallGhost
        drag={externalWallDrag}
        color={currentPlayerColor}
      />

      {/* Resign Confirmation Dialog */}
      {confirmResignOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="resign-confirm-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--pc-text)]">Resign this match?</h3>
            <p className="mt-1.5 text-xs text-[var(--pc-text-muted)]">
              This will immediately forfeit the current match.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResignOpen(false)}
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)]"
              >
                Keep Playing
              </button>
              <button
                type="button"
                data-testid="confirm-resign-btn"
                onClick={() => {
                  setConfirmResignOpen(false);
                  resign();
                }}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                Resign Match
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Premium Animated Match Result Modal */}
      <MatchResultModal
        open={resultModalOpen && isFinished}
        playCelebration={resultPlayCelebration}
        onClose={() => setResultModalOpen(false)}
        matchKey={`local-${finishKey}`}
        modeLabel={modeLabel}
        status="finished"
        winnerSeat={game.winnerId}
        winReason={game.winReason ?? null}
        finalGameState={game}
        openingName={detectedOpening?.name ?? null}
        ratingChanges={botRatingChanges}
        viewerSeat={setup.mode === 'computer' ? 0 : null}
        isLocalPassAndPlay={setup.mode === 'local'}
        isFourPlayer={isFourPlayer}
        isTimed={hasClock}
        participants={resultParticipants}
        totalPlies={game.ply}
        durationSec={durationSec}
        onPlayAgain={() => {
          setResultModalOpen(false);
          rematch();
        }}
        onAnalyzeGame={
          onOpenLocalReplay && game.moveHistory.length > 0
            ? () => {
                setResultModalOpen(false);
                onOpenLocalReplay(buildLocalReplayBundle(), true);
              }
            : undefined
        }
        onWatchReplay={
          onOpenLocalReplay && game.moveHistory.length > 0
            ? () => {
                setResultModalOpen(false);
                onOpenLocalReplay(buildLocalReplayBundle(), false);
              }
            : undefined
        }
        onBackToLobby={() => {
          setResultModalOpen(false);
          onBackToLobby();
        }}
      />
    </div>
  );
};
