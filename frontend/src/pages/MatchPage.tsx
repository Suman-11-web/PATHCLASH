import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Flag,
  Handshake,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Move,
  RotateCw,
  Settings,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { createInitialState, getAllShortestDistances } from '../game-engine';
import type { WallAnchor } from '../game-engine/boardGeometry';
import { FloatingWallGhost } from '../components/FloatingWallGhost';
import { GameBoard } from '../components/GameBoard';
import { MatchResultModal, type MatchResultParticipant } from '../components/MatchResultModal';
import { PlayerCard } from '../components/PlayerCard';
import { useInventoryWallDrag } from '../hooks/useInventoryWallDrag';
import type { PlayerProfileDTO, ReplayBundleDTO } from '../services/api';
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
  const {
    setup,
    game,
    inputMode,
    pendingWall,
    clocksMs,
    isAIThinking,
    aiMeta,
    startedAtMs,
    finishedAtMs,
    errorToast,
    errorNonce,
    setInputMode,
    setPendingWall,
    submitMove,
    confirmPendingWall,
    undo,
    resign,
    draw,
    rematch,
    tickClock,
    clearError,
  } = useGameStore();

  const {
    boardTheme,
    pawnColorPreset,
    soundEnabled,
    setSoundEnabled,
    autoRotateLocal,
    showShortestPath,
    setShowShortestPath,
    reducedMotion,
    animationIntensity,
  } = useSettingsStore();

  const [focusMode, setFocusMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultPlayCelebration, setResultPlayCelebration] = useState(false);
  const autoOpenedFinishRef = useRef<string | null>(null);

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

  const { externalWallDrag, startWallDrag } = useInventoryWallDrag(
    inputMode === 'wall_H' ? 'H' : inputMode === 'wall_V' ? 'V' : null
  );

  const handleExternalWallDrop = useCallback(
    (wall: WallAnchor | null, isTouch: boolean) => {
      if (!wall) return;
      if (isTouch) {
        setPendingWall(wall);
      } else {
        submitMove({ type: 'wall', wall });
      }
    },
    [setPendingWall, submitMove]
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

  // Live clock tick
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

  // Auto-dismiss error toast
  useEffect(() => {
    if (!errorToast) return;
    const t = window.setTimeout(() => clearError(), 3200);
    return () => window.clearTimeout(t);
  }, [errorToast, errorNonce, clearError]);

  const distances = useMemo(() => getAllShortestDistances(game), [game]);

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

  const isFinished = game.status === 'finished';
  const finishKey = `${startedAtMs}:${finishedAtMs ?? ''}`;

  // Automatically open MatchResultModal strictly once per completed local match
  useEffect(() => {
    if (!isFinished) {
      setResultModalOpen(false);
      setResultPlayCelebration(false);
      return;
    }
    if (autoOpenedFinishRef.current !== finishKey) {
      autoOpenedFinishRef.current = finishKey;
      setResultPlayCelebration(true);
      setResultModalOpen(true);
    }
  }, [isFinished, finishKey]);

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

  const currentPlayer = game.players[game.currentPlayerIndex];
  const canPlaceWall =
    game.status === 'playing' && !isAIThinking && (currentPlayer?.wallsRemaining ?? 0) > 0;
  const winner = game.winnerId !== null ? game.players[game.winnerId] : null;
  const activeClockMs = clocksMs[game.currentPlayerIndex] ?? 0;
  const isLowTime = hasClock && game.status === 'playing' && game.ply > 0 && activeClockMs > 0 && activeClockMs <= 30_000;

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-1rem)] w-full max-w-[1360px] flex-col justify-center gap-3 overflow-x-clip px-2.5 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 lg:flex-row lg:items-center lg:gap-6 lg:py-4">
      {/* Center Gameplay Stage */}
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        {/* Live Match Feedback Pill (Turn / Thinking / Low Time / Result) */}
        <div
          data-testid="match-status-pill"
          className={`hidden w-full max-w-[min(680px,100%)] items-center justify-between rounded-lg border px-3 py-1.5 text-xs font-semibold lg:flex ${
            game.status === 'finished'
              ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
              : isLowTime
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                : 'border-[var(--pc-border)] bg-[var(--pc-surface)]/80 text-[var(--pc-text-muted)]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                game.status === 'finished'
                  ? 'bg-emerald-400'
                  : isLowTime
                    ? 'bg-amber-400'
                    : isAIThinking && !noMotion
                      ? 'animate-pulse bg-[#22D3EE]'
                      : 'bg-[#8B5CF6]'
              }`}
            />
            <span data-testid="desktop-turn-status" className="text-[var(--pc-text)]">
              {isFinished
                ? 'Match Complete'
                : isAIThinking
                  ? `${currentPlayer?.name ?? 'PathBot'} thinking…`
                  : isLowTime
                    ? `Low Time · ${currentPlayer?.name}'s Turn`
                    : `${currentPlayer?.name}'s Turn`}
            </span>
          </span>
          <span className="font-mono-num text-[11px]">
            {setup.boardSize}×{setup.boardSize} · {setup.timeControl.label} · Ply {game.ply}
          </span>
        </div>
        {/* Mobile Compact Top Bar */}
        <div className="flex w-full max-w-[min(640px,100%)] items-center justify-between lg:hidden">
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
            className={`text-xs font-semibold ${
              isFinished ? 'text-emerald-300' : 'text-[var(--pc-text-muted)]'
            }`}
          >
            {isFinished
              ? 'Match Complete'
              : `${setup.boardSize}×${setup.boardSize} · ${setup.timeControl.label}`}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              data-testid="mobile-options-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Match options"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Collapsible Options Menu */}
        {mobileMenuOpen && (
          <div className="grid w-full max-w-[min(640px,100%)] grid-cols-2 gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2.5 lg:hidden">
            <button
              type="button"
              disabled={game.moveHistory.length === 0 || isFinished}
              onClick={() => {
                undo();
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={() => {
                draw();
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)] disabled:opacity-40"
            >
              <Handshake className="h-3.5 w-3.5" /> Draw
            </button>
            <button
              type="button"
              onClick={() => {
                setShowShortestPath(!showShortestPath);
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)]"
            >
              <Compass className="h-3.5 w-3.5" /> {showShortestPath ? 'Hide Paths' : 'Show Paths'}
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
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={() => {
                setMobileMenuOpen(false);
                setConfirmResignOpen(true);
              }}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 py-2 text-xs font-semibold text-red-300 disabled:opacity-40"
            >
              <Flag className="h-3.5 w-3.5" /> Resign Match
            </button>
          </div>
        )}

        {/* Mobile Top Player Card(s) */}
        {isFourPlayer ? (
          <div className="grid w-full max-w-[min(640px,100%)] grid-cols-2 gap-1.5 lg:hidden">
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
                canDragWall={
                  game.status === 'playing' &&
                  !isAIThinking &&
                  game.currentPlayerIndex === idx &&
                  !pl.isAI
                }
                onStartWallDrag={startWallDrag}
                compact
              />
            ))}
          </div>
        ) : (
          <div className="w-full max-w-[min(640px,100%)] lg:hidden">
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
          </div>
        )}

        {/* Invalid Move Toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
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
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                Match Complete{winner ? ` · ${winner.name} wins` : ' · Draw'}
              </span>
            </div>
            <button
              type="button"
              data-testid="view-results-btn"
              onClick={() => {
                setResultPlayCelebration(false);
                setResultModalOpen(true);
              }}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
            >
              View Results
            </button>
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
          className={
            focusMode
              ? 'max-w-[min(780px,calc(100dvh-96px))]'
              : 'max-w-[min(680px,calc(100dvh-130px))] lg:max-w-[min(700px,calc(100dvh-96px))]'
          }
        />

        {/* Staged Wall Confirmation Bar (Rotate / Cancel / Confirm) */}
        {pendingWall && game.status === 'playing' && (
          <div
            data-testid="wall-confirm-bar"
            className="flex w-full max-w-[min(680px,100%)] flex-wrap items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 px-3 py-2"
          >
            <span className="text-xs font-semibold text-[var(--pc-text)]">
              {pendingWall.orientation === 'H' ? 'Horizontal' : 'Vertical'} Barricade
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="wall-rotate-btn"
                onClick={() =>
                  setPendingWall({
                    ...pendingWall,
                    orientation: pendingWall.orientation === 'H' ? 'V' : 'H',
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pc-text)]"
              >
                <RotateCw className="h-3.5 w-3.5" /> Rotate
              </button>
              <button
                type="button"
                data-testid="wall-cancel-btn"
                onClick={() => setPendingWall(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
              <button
                type="button"
                data-testid="wall-confirm-btn"
                onClick={confirmPendingWall}
                className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                <Check className="h-3.5 w-3.5" /> Confirm
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Player Card + Primary Action Controls */}
        <div className="w-full max-w-[min(640px,100%)] space-y-2 lg:hidden">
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
              canDragWall={
                game.status === 'playing' &&
                !isAIThinking &&
                game.currentPlayerIndex === bottomPlayerIdx &&
                !game.players[bottomPlayerIdx].isAI
              }
              onStartWallDrag={startWallDrag}
              compact
            />
          )}

          {/* Clean 3-button primary mobile bar + Results/Resign */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={isFinished}
              onClick={() => setInputMode('pawn')}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
                inputMode === 'pawn'
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                  : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
              }`}
            >
              <Move className="h-4 w-4" />
              Move
            </button>
            <button
              type="button"
              disabled={!canPlaceWall}
              onClick={() => setInputMode(inputMode === 'wall_H' ? 'pawn' : 'wall_H')}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
                inputMode === 'wall_H'
                  ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                  : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
              }`}
            >
              <Minus className="h-4 w-4" />
              H-Wall
            </button>
            <button
              type="button"
              disabled={!canPlaceWall}
              onClick={() => setInputMode(inputMode === 'wall_V' ? 'pawn' : 'wall_V')}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
                inputMode === 'wall_V'
                  ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                  : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
              }`}
            >
              <Minus className="h-4 w-4 rotate-90" />
              V-Wall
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
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 text-[11px] font-semibold text-[var(--pc-text-muted)]"
            >
              {isFinished ? (
                <>
                  <Trophy className="h-4 w-4 text-amber-300" />
                  Results
                </>
              ) : (
                <>
                  <Flag className="h-4 w-4 text-red-400" />
                  Resign
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Right Column: Desktop Match Control Panel (hidden in focus mode unless toggled back) */}
      {focusMode ? (
        <button
          type="button"
          onClick={toggleFullscreen}
          className="fixed top-4 right-4 z-30 hidden items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)]/95 px-3 py-2 text-xs font-semibold text-[var(--pc-text)] shadow-lg backdrop-blur lg:inline-flex"
        >
          <Minimize2 className="h-3.5 w-3.5" /> Exit Focus
        </button>
      ) : (
        <aside className="flex w-full flex-col gap-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 lg:w-[348px] lg:shrink-0">
          {/* Panel Top Header */}
          <div className="hidden items-center justify-between border-b border-[var(--pc-border)] pb-3 lg:flex">
            <button
              type="button"
              onClick={onBackToLobby}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <ArrowLeft className="h-4 w-4" />
              Lobby
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowShortestPath(!showShortestPath)}
                title="Toggle shortest-path overlay"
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
                title="Settings & Board Studio"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop Player Cards */}
          <div className="hidden space-y-2 lg:block" data-testid="match-player-cards">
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
                  canDragWall={
                    game.status === 'playing' &&
                    !isAIThinking &&
                    game.currentPlayerIndex === idx &&
                    !pl.isAI
                  }
                  onStartWallDrag={startWallDrag}
                  compact
                />
              ))
            ) : (
              <>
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
                  canDragWall={
                    game.status === 'playing' &&
                    !isAIThinking &&
                    game.currentPlayerIndex === topPlayerIdx &&
                    !game.players[topPlayerIdx].isAI
                  }
                  onStartWallDrag={startWallDrag}
                />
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
                  canDragWall={
                    game.status === 'playing' &&
                    !isAIThinking &&
                    game.currentPlayerIndex === bottomPlayerIdx &&
                    !game.players[bottomPlayerIdx].isAI
                  }
                  onStartWallDrag={startWallDrag}
                />
              </>
            )}
          </div>

          {/* Desktop Input Mode Switcher */}
          <div className="hidden space-y-2 lg:block">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
              <span>Controls</span>
              <span className="font-normal normal-case">H / V / R · Drag pawn or wall</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={isFinished}
                onClick={() => setInputMode('pawn')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                  inputMode === 'pawn'
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                }`}
              >
                <Move className="h-3.5 w-3.5" /> Move
              </button>
              <button
                type="button"
                disabled={!canPlaceWall}
                onClick={() => setInputMode(inputMode === 'wall_H' ? 'pawn' : 'wall_H')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  inputMode === 'wall_H'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                }`}
              >
                <Minus className="h-3.5 w-3.5" /> H-Wall
              </button>
              <button
                type="button"
                disabled={!canPlaceWall}
                onClick={() => setInputMode(inputMode === 'wall_V' ? 'pawn' : 'wall_V')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  inputMode === 'wall_V'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                }`}
              >
                <Minus className="h-3.5 w-3.5 rotate-90" /> V-Wall
              </button>
            </div>
          </div>

          {setup.mode === 'computer' && aiMeta && (
            <div className="flex items-center justify-between rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3 py-1.5 text-[11px] text-[var(--pc-text-muted)]">
              <span>PathBot</span>
              <span className="font-mono-num">
                depth {aiMeta.depth} · {aiMeta.nodes} nodes · {aiMeta.elapsedMs}ms
              </span>
            </div>
          )}

          {/* Collapsible Move History */}
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => setHistoryOpen((o) => !o)}
              className="mb-1.5 flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              <span>Move History</span>
              <span className="inline-flex items-center gap-1.5 font-mono-num">
                {game.ply} plies
                {historyOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {historyOpen && (
              <div className="h-36 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2 lg:h-44">
                {game.moveHistory.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[var(--pc-text-muted)]">
                    No moves yet. Click or drag your pawn, or hover between cells to place a wall.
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

          {/* Desktop Bottom Controls */}
          <div className="hidden grid-cols-3 gap-2 pt-1 lg:grid">
            <button
              type="button"
              disabled={game.moveHistory.length === 0 || isFinished}
              onClick={undo}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[var(--pc-border-strong)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={draw}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pc-text)] transition hover:border-[var(--pc-border-strong)] disabled:opacity-40"
            >
              <Handshake className="h-3.5 w-3.5" /> Draw
            </button>
            <button
              type="button"
              disabled={game.status !== 'playing'}
              onClick={() => setConfirmResignOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-40"
            >
              <Flag className="h-3.5 w-3.5" /> Resign
            </button>
          </div>
        </aside>
      )}

      {/* Floating pointer-following barricade ghost during inventory drag */}
      <FloatingWallGhost
        drag={externalWallDrag}
        color={seatColors[game.currentPlayerIndex] ?? theme.p1Color}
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
