import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Flag,
  Handshake,
  Link2,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Move,
  RefreshCw,
  RotateCw,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { WallAnchor } from '../game-engine/boardGeometry';
import { FloatingWallGhost } from '../components/FloatingWallGhost';
import { GameBoard } from '../components/GameBoard';
import { MatchResultModal, type MatchResultParticipant } from '../components/MatchResultModal';
import { PlayerCard } from '../components/PlayerCard';
import { useInventoryWallDrag } from '../hooks/useInventoryWallDrag';
import { copyToClipboard } from '../services/debug';
import { useOnlineStore } from '../stores/useOnlineStore';
import { PAWN_COLOR_PRESETS, useSettingsStore } from '../stores/useSettingsStore';
import { BOARD_THEMES } from '../themes/boardThemes';

interface OnlineMatchPageProps {
  onBackToLobby: () => void;
  onOpenSettings: () => void;
  onOpenReplay?: (matchId: string, autoAnalyze?: boolean) => void;
  onFindNewOpponent?: (
    mode: 'quick' | 'ranked' | 'four_player',
    timeSec: number,
    incSec: number
  ) => void;
  onOpenTournamentBracket?: () => void;
}

const MODE_LABELS: Record<string, string> = {
  quick: 'Online Casual',
  ranked: 'Ranked Arena',
  friend: 'Private Match',
  four_player: '4-Player Arena',
  tournament: 'Tournament Match',
};

export const OnlineMatchPage: React.FC<OnlineMatchPageProps> = ({
  onBackToLobby,
  onOpenSettings,
  onOpenReplay,
  onFindNewOpponent,
  onOpenTournamentBracket,
}) => {
  const {
    match,
    clocksMs,
    inputMode,
    pendingWall,
    submitting,
    backendOnline,
    reconnecting,
    errorToast,
    errorNonce,
    pollMatch,
    submitOnlineMove,
    confirmPendingWall,
    resignOnline,
    sendDrawDecision,
    requestRematch,
    acceptRematch,
    declineRematch,
    cancelRematch,
    leaveMatch,
    setInputMode,
    setPendingWall,
    tickLocalClock,
    clearError,
  } = useOnlineStore();

  const {
    boardTheme,
    pawnColorPreset,
    soundEnabled,
    setSoundEnabled,
  } = useSettingsStore();

  const theme = BOARD_THEMES[boardTheme];
  const seatColors = PAWN_COLOR_PRESETS[pawnColorPreset]?.colors ?? [
    theme.p1Color,
    theme.p2Color,
    '#F59E0B',
    '#F43F5E',
  ];

  const [copiedLink, setCopiedLink] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  // Automatic one-time modal open per completed match (immune to repeated polling)
  const autoOpenedMatchesRef = useRef<Set<string>>(new Set());
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [modalPlayCelebration, setModalPlayCelebration] = useState(false);

  const { externalWallDrag, startWallDrag } = useInventoryWallDrag(
    inputMode === 'wall_H' ? 'H' : inputMode === 'wall_V' ? 'V' : null
  );

  const handleExternalWallDrop = useCallback(
    (wall: WallAnchor | null, isTouch: boolean) => {
      if (!wall) return;
      if (isTouch) {
        setPendingWall(wall);
      } else {
        void submitOnlineMove({ type: 'wall', wall });
      }
    },
    [setPendingWall, submitOnlineMove]
  );

  // Sync match ID to URL for seamless page-reload reconnection
  useEffect(() => {
    if (!match) return;
    const url = new URL(window.location.href);
    url.searchParams.set('match', match.id);
    url.searchParams.delete('join');
    window.history.replaceState({}, '', url.toString());
  }, [match?.id]);

  // Automatically open MatchResultModal ONCE when authoritative match state becomes terminal
  useEffect(() => {
    if (!match) {
      setResultModalOpen(false);
      return;
    }
    if (match.status === 'playing') {
      setResultModalOpen(false);
      return;
    }
    if (!autoOpenedMatchesRef.current.has(match.id)) {
      autoOpenedMatchesRef.current.add(match.id);
      setConfirmResignOpen(false);
      setMobileMenuOpen(false);
      setModalPlayCelebration(true);
      setResultModalOpen(true);
    }
  }, [match?.id, match?.status]);

  // Adaptive HTTP Polling — stop polling completely when finished unless rematch is eligible
  useEffect(() => {
    if (!match) return;
    const isTerminal = match.status !== 'playing';
    const shouldPollPostMatch =
      match.status === 'finished' &&
      !match.is_spectator &&
      match.mode !== 'tournament' &&
      !match.rematch_match_id;

    if (isTerminal && !shouldPollPostMatch) {
      return;
    }

    const isMyTurn =
      !match.is_spectator &&
      match.status === 'playing' &&
      match.state.currentPlayerIndex === match.viewer_seat;

    const intervalMs = isTerminal
      ? 2400
      : match.is_spectator
        ? 1500
        : isMyTurn
          ? 2000
          : 900;

    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pollMatch();
      }
    }, intervalMs);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void pollMatch();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [
    match?.id,
    match?.status,
    match?.mode,
    match?.rematch_match_id,
    match?.state.currentPlayerIndex,
    match?.viewer_seat,
    match?.is_spectator,
    pollMatch,
  ]);

  // Smooth local clock countdown between server syncs (strictly frozen when terminal)
  useEffect(() => {
    if (!match || match.status !== 'playing' || match.time_control_sec <= 0) return;
    let last = performance.now();
    const t = window.setInterval(() => {
      const now = performance.now();
      tickLocalClock(now - last);
      last = now;
    }, 150);
    return () => window.clearInterval(t);
  }, [match?.id, match?.status, match?.time_control_sec, tickLocalClock]);

  useEffect(() => {
    if (!errorToast) return;
    const t = window.setTimeout(() => clearError(), 3400);
    return () => window.clearTimeout(t);
  }, [errorToast, errorNonce, clearError]);

  const movePairs = useMemo(() => {
    if (!match) return [];
    const pairs: Array<{ turn: number; p1?: string; p2?: string }> = [];
    const hist = match.state.moveHistory ?? [];
    for (let i = 0; i < hist.length; i += 2) {
      pairs.push({
        turn: Math.floor(i / 2) + 1,
        p1: hist[i]?.notation,
        p2: hist[i + 1]?.notation,
      });
    }
    return pairs;
  }, [match]);

  const resultParticipants = useMemo<MatchResultParticipant[]>(() => {
    if (!match) return [];
    return match.players.map((profile, idx) => {
      const statePlayer = match.state.players[idx];
      const wallsRemaining = statePlayer?.wallsRemaining ?? 0;
      const wallsUsed =
        match.barricades_used && idx < match.barricades_used.length
          ? match.barricades_used[idx]
          : Math.max(0, match.walls_per_player - wallsRemaining);
      return {
        seat: idx,
        name: profile.display_name,
        avatarColor: profile.avatar_color || seatColors[idx] || '#8B5CF6',
        wallsUsed,
        wallsRemaining,
        wallsTotal: match.walls_per_player,
        clockMs: clocksMs[idx] ?? 0,
        eliminated: Boolean(statePlayer?.eliminated),
        isViewer: match.viewer_seat === idx,
      };
    });
  }, [match, clocksMs, seatColors]);

  if (!match) return null;

  const isTerminal = match.status !== 'playing';
  const isFourPlayer = match.player_count === 4 || match.state.players.length === 4;
  const hasClock = match.time_control_sec > 0;
  const rotated = !isFourPlayer && match.viewer_seat === 1;
  const topSeat = rotated ? 0 : 1;
  const bottomSeat = rotated ? 1 : 0;

  const isMyTurn =
    !match.is_spectator &&
    !isTerminal &&
    match.state.currentPlayerIndex === match.viewer_seat;

  const myPlayer = match.viewer_seat !== null ? match.state.players[match.viewer_seat] : null;
  const canPlaceWall = isMyTurn && !submitting && (myPlayer?.wallsRemaining ?? 0) > 0;

  const incomingDrawOffer =
    !match.is_spectator &&
    !isTerminal &&
    match.draw_offered_by_seat !== null &&
    match.draw_offered_by_seat !== match.viewer_seat;

  const myDrawOfferSent =
    !match.is_spectator &&
    !isTerminal &&
    match.draw_offered_by_seat !== null &&
    match.draw_offered_by_seat === match.viewer_seat;

  const winnerName =
    match.winner_seat !== null ? match.players[match.winner_seat]?.display_name : null;

  const turnStatusLabel = isTerminal
    ? 'Match Complete'
    : reconnecting
      ? 'Reconnecting…'
      : match.is_spectator
        ? `${match.players[match.state.currentPlayerIndex]?.display_name ?? 'Player'}'s Turn`
        : isMyTurn
          ? 'Your Turn'
          : "Opponent's Turn";

  const handleBack = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('match');
    window.history.replaceState({}, '', url.toString());
    leaveMatch();
    onBackToLobby();
  };

  const handleReopenResults = () => {
    setModalPlayCelebration(false);
    setResultModalOpen(true);
  };

  const copySpectateLink = async () => {
    const link = `${window.location.origin}/?match=${match.id}`;
    const ok = await copyToClipboard(link);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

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

  const canFindNewOpponent =
    !match.is_spectator &&
    (match.mode === 'quick' || match.mode === 'ranked' || match.mode === 'four_player') &&
    Boolean(onFindNewOpponent);

  const rematchPendingFromOther =
    match.status === 'finished' &&
    !match.is_spectator &&
    match.rematch?.status === 'pending' &&
    match.viewer_seat !== null &&
    !match.rematch.accepted_seats.includes(match.viewer_seat);

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-1rem)] w-full max-w-[1360px] flex-col justify-center gap-3 overflow-x-clip px-2.5 py-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 lg:flex-row lg:items-center lg:gap-6 lg:py-4">
      {/* Center Gameplay Stage */}
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        {/* Mobile Compact Top Bar */}
        <div className="flex w-full max-w-[min(640px,100%)] items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Lobby
          </button>
          <span
            data-testid="mobile-turn-status"
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
              isTerminal ? 'text-amber-300' : 'text-[var(--pc-text-muted)]'
            }`}
          >
            {isTerminal ? (
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
            ) : backendOnline && !reconnecting ? (
              <Wifi className="h-3.5 w-3.5 text-[#22C55E]" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            {turnStatusLabel}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Match options"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact Match Complete Banner (shown whenever modal is dismissed) */}
        {isTerminal && !resultModalOpen && (
          <div
            data-testid="match-complete-banner"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3.5 py-2 text-xs font-semibold text-amber-100"
          >
            <span className="flex items-center gap-2 truncate">
              <Trophy className="h-4 w-4 shrink-0 text-amber-300" />
              <span className="truncate">
                Match Complete
                {match.status === 'finished'
                  ? winnerName
                    ? ` · ${winnerName} won`
                    : ' · Draw'
                  : match.status === 'cancelled'
                    ? ' · Cancelled'
                    : ' · Abandoned'}
              </span>
            </span>
            <button
              type="button"
              data-testid="view-results-btn"
              onClick={handleReopenResults}
              className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              View Results
            </button>
          </div>
        )}

        {/* Mobile Options Drawer */}
        {mobileMenuOpen && (
          <div className="grid w-full max-w-[min(640px,100%)] grid-cols-2 gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2.5 lg:hidden">
            {!match.is_spectator && (
              <button
                type="button"
                disabled={isTerminal || myDrawOfferSent}
                onClick={() => {
                  void sendDrawDecision('offer');
                  setMobileMenuOpen(false);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)] disabled:opacity-40"
              >
                <Handshake className="h-3.5 w-3.5" /> {myDrawOfferSent ? 'Draw Offered' : 'Offer Draw'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                copySpectateLink();
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] py-2 text-xs font-semibold text-[var(--pc-text)]"
            >
              <Link2 className="h-3.5 w-3.5" /> {copiedLink ? 'Copied!' : 'Share Link'}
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
            {!match.is_spectator && (
              <button
                type="button"
                disabled={isTerminal}
                onClick={() => {
                  setMobileMenuOpen(false);
                  setConfirmResignOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 py-2 text-xs font-semibold text-red-300 disabled:opacity-40"
              >
                <Flag className="h-3.5 w-3.5" /> Resign
              </button>
            )}
          </div>
        )}

        {/* Reconnecting indicator */}
        {reconnecting && !isTerminal && (
          <div
            data-testid="online-reconnecting-banner"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            Connection interrupted — reconnecting to match…
          </div>
        )}

        {/* Spectator notice */}
        {match.is_spectator && (
          <div className="flex w-full max-w-[min(680px,100%)] items-center justify-between rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3.5 py-2 text-xs font-semibold text-[#22D3EE]">
            <span className="flex items-center gap-2">
              <Eye className="h-4 w-4" /> {isTerminal ? 'Match Complete (Spectator)' : 'Spectating Live Match'}
            </span>
            {(match.spectator_count ?? 0) > 0 && (
              <span className="font-mono-num text-[11px]">{match.spectator_count} watching</span>
            )}
          </div>
        )}

        {/* Incoming Rematch Request Banner (visible when modal dismissed) */}
        {rematchPendingFromOther && !resultModalOpen && (
          <div className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)]">
            <span>Opponent requested a rematch!</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void declineRematch()}
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => void acceptRematch()}
                className="rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                Accept
              </button>
            </div>
          </div>
        )}

        {/* Low Time Warning Banner */}
        {hasClock &&
          !isTerminal &&
          match.state.ply > 0 &&
          (clocksMs[match.state.currentPlayerIndex] ?? 0) > 0 &&
          (clocksMs[match.state.currentPlayerIndex] ?? 0) <= 30_000 && (
            <div className="flex w-full max-w-[min(680px,100%)] items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200">
              <span>Low Time — under 30 seconds remaining for {match.players[match.state.currentPlayerIndex]?.display_name}</span>
            </div>
          )}

        {/* Incoming Draw Offer */}
        {incomingDrawOffer && (
          <div className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-100">
            <span>Opponent offered a draw.</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void sendDrawDecision('decline')}
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs text-[var(--pc-text)]"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => void sendDrawDecision('accept')}
                className="rounded-lg bg-[#22C55E] px-3 py-1 text-xs font-bold text-slate-950"
              >
                Accept Draw
              </button>
            </div>
          </div>
        )}

        {/* Mobile Top Player Card(s) */}
        {isFourPlayer ? (
          <div className="grid w-full max-w-[min(640px,100%)] grid-cols-2 gap-1.5 lg:hidden">
            {match.state.players.map((pl, idx) => (
              <PlayerCard
                key={pl.id}
                player={{
                  ...pl,
                  name: match.players[idx]?.display_name ?? pl.name,
                }}
                maxWalls={match.walls_per_player}
                isActive={!isTerminal && match.state.currentPlayerIndex === idx}
                isWinner={match.status === 'finished' && match.winner_seat === idx}
                clockMs={clocksMs[idx] ?? 0}
                hasClock={hasClock}
                color={seatColors[idx] ?? theme.p1Color}
                canDragWall={isMyTurn && match.viewer_seat === idx && !submitting}
                onStartWallDrag={startWallDrag}
                compact
              />
            ))}
          </div>
        ) : (
          <div className="w-full max-w-[min(640px,100%)] lg:hidden">
            <PlayerCard
              player={{
                ...match.state.players[topSeat],
                name: match.players[topSeat]?.display_name ?? match.state.players[topSeat].name,
              }}
              maxWalls={match.walls_per_player}
              isActive={!isTerminal && match.state.currentPlayerIndex === topSeat}
              isWinner={match.status === 'finished' && match.winner_seat === topSeat}
              clockMs={clocksMs[topSeat] ?? 0}
              hasClock={hasClock}
              color={seatColors[topSeat] ?? theme.p1Color}
              compact
            />
          </div>
        )}

        {/* Error toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              {errorToast}
            </span>
            <button type="button" onClick={clearError}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Centerpiece GameBoard */}
        <GameBoard
          game={match.state}
          inputMode={inputMode}
          pendingWall={pendingWall}
          onMove={(action) => void submitOnlineMove(action)}
          onSelectPendingWall={setPendingWall}
          onSetInputMode={setInputMode}
          disabled={!isMyTurn || submitting || isTerminal}
          isSubmitting={submitting}
          rotated={rotated}
          errorNonce={errorNonce}
          externalWallDrag={externalWallDrag}
          onExternalWallDrop={handleExternalWallDrop}
          className={
            focusMode
              ? 'max-w-[min(780px,calc(100dvh-96px))]'
              : 'max-w-[min(680px,calc(100dvh-130px))] lg:max-w-[min(700px,calc(100dvh-96px))]'
          }
        />

        {/* Staged Wall Confirmation Bar */}
        {pendingWall && isMyTurn && !isTerminal && (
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
                onClick={() => void confirmPendingWall()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                <Check className="h-3.5 w-3.5" /> Confirm
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Player + Controls */}
        <div className="w-full max-w-[min(640px,100%)] space-y-2 lg:hidden">
          {!isFourPlayer && (
            <PlayerCard
              player={{
                ...match.state.players[bottomSeat],
                name: match.players[bottomSeat]?.display_name ?? match.state.players[bottomSeat].name,
              }}
              maxWalls={match.walls_per_player}
              isActive={!isTerminal && match.state.currentPlayerIndex === bottomSeat}
              isWinner={match.status === 'finished' && match.winner_seat === bottomSeat}
              clockMs={clocksMs[bottomSeat] ?? 0}
              hasClock={hasClock}
              color={seatColors[bottomSeat] ?? theme.p1Color}
              canDragWall={isMyTurn && match.viewer_seat === bottomSeat && !submitting}
              onStartWallDrag={startWallDrag}
              compact
            />
          )}

          {!match.is_spectator && (
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                disabled={isTerminal || !isMyTurn}
                onClick={() => setInputMode('pawn')}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold disabled:opacity-40 ${
                  inputMode === 'pawn' && !isTerminal
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
                }`}
              >
                <Move className="h-4 w-4" /> Move
              </button>
              <button
                type="button"
                disabled={!canPlaceWall}
                onClick={() => setInputMode(inputMode === 'wall_H' ? 'pawn' : 'wall_H')}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold disabled:opacity-40 ${
                  inputMode === 'wall_H' && !isTerminal
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
                }`}
              >
                <Minus className="h-4 w-4" /> H-Wall
              </button>
              <button
                type="button"
                disabled={!canPlaceWall}
                onClick={() => setInputMode(inputMode === 'wall_V' ? 'pawn' : 'wall_V')}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border py-2 text-[11px] font-semibold disabled:opacity-40 ${
                  inputMode === 'wall_V' && !isTerminal
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
                }`}
              >
                <Minus className="h-4 w-4 rotate-90" /> V-Wall
              </button>
              <button
                type="button"
                onClick={() => (isTerminal ? handleReopenResults() : setConfirmResignOpen(true))}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 text-[11px] font-semibold text-[var(--pc-text-muted)]"
              >
                {isTerminal ? (
                  <>
                    <Trophy className="h-4 w-4 text-amber-400" /> Results
                  </>
                ) : (
                  <>
                    <Flag className="h-4 w-4 text-red-400" /> Resign
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Desktop Match Control Panel */}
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
          <div className="hidden items-center justify-between border-b border-[var(--pc-border)] pb-3 lg:flex">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <ArrowLeft className="h-4 w-4" /> Lobby
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowDiagnostics((d) => !d)}
                title={isTerminal ? 'Match Complete' : backendOnline ? 'Connected (click for diagnostics)' : 'Reconnecting'}
                data-testid="online-sync-badge"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
              >
                {isTerminal ? (
                  <Trophy className="h-3 w-3 text-amber-400" />
                ) : backendOnline && !reconnecting ? (
                  <Wifi className="h-3 w-3 text-[#22C55E]" />
                ) : (
                  <WifiOff className="h-3 w-3 text-amber-400" />
                )}
                <span>{isTerminal ? 'Match Complete' : reconnecting ? 'Reconnecting' : 'Live'}</span>
                <span className={showDiagnostics ? 'font-mono-num' : 'sr-only'}>
                  v{match.state_version}
                </span>
              </button>
              <button
                type="button"
                onClick={copySpectateLink}
                title="Copy match / spectate link"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                {copiedLink ? <Check className="h-4 w-4 text-[#22C55E]" /> : <Link2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSoundEnabled(!soundEnabled)}
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                title="Focus / Fullscreen mode"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Desktop Player Cards */}
          <div className="hidden space-y-2 lg:block">
            {isFourPlayer ? (
              match.state.players.map((pl, idx) => (
                <PlayerCard
                  key={pl.id}
                  player={{
                    ...pl,
                    name: match.players[idx]
                      ? `${match.players[idx].display_name} (${match.players[idx].elo_rating})`
                      : pl.name,
                  }}
                  maxWalls={match.walls_per_player}
                  isActive={!isTerminal && match.state.currentPlayerIndex === idx}
                  isWinner={match.status === 'finished' && match.winner_seat === idx}
                  clockMs={clocksMs[idx] ?? 0}
                  hasClock={hasClock}
                  color={seatColors[idx] ?? theme.p1Color}
                  canDragWall={isMyTurn && match.viewer_seat === idx && !submitting}
                  onStartWallDrag={startWallDrag}
                  compact
                />
              ))
            ) : (
              <>
                <PlayerCard
                  player={{
                    ...match.state.players[topSeat],
                    name: `${match.players[topSeat].display_name} (${match.players[topSeat].elo_rating})`,
                  }}
                  maxWalls={match.walls_per_player}
                  isActive={!isTerminal && match.state.currentPlayerIndex === topSeat}
                  isWinner={match.status === 'finished' && match.winner_seat === topSeat}
                  clockMs={clocksMs[topSeat] ?? 0}
                  hasClock={hasClock}
                  color={seatColors[topSeat] ?? theme.p1Color}
                />
                <PlayerCard
                  player={{
                    ...match.state.players[bottomSeat],
                    name: `${match.players[bottomSeat].display_name} (${match.players[bottomSeat].elo_rating})`,
                  }}
                  maxWalls={match.walls_per_player}
                  isActive={!isTerminal && match.state.currentPlayerIndex === bottomSeat}
                  isWinner={match.status === 'finished' && match.winner_seat === bottomSeat}
                  clockMs={clocksMs[bottomSeat] ?? 0}
                  hasClock={hasClock}
                  color={seatColors[bottomSeat] ?? theme.p1Color}
                  canDragWall={isMyTurn && match.viewer_seat === bottomSeat && !submitting}
                  onStartWallDrag={startWallDrag}
                />
              </>
            )}
          </div>

          {/* Compact Desktop Sidebar Reopen Action when completed */}
          {isTerminal && (
            <button
              type="button"
              onClick={handleReopenResults}
              className="hidden w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 lg:flex"
            >
              <Trophy className="h-4 w-4 text-amber-300" /> View Match Results
            </button>
          )}

          {/* Desktop Input Mode Switcher */}
          {!match.is_spectator && (
            <div className="hidden space-y-2 lg:block">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
                <span data-testid="desktop-turn-status">{turnStatusLabel}</span>
                <span className="font-normal normal-case">
                  {isTerminal ? 'Board locked' : 'H / V / R · Drag pawn or wall'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!isMyTurn || isTerminal}
                  onClick={() => setInputMode('pawn')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold disabled:opacity-40 ${
                    inputMode === 'pawn' && !isTerminal
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/20 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Move className="h-3.5 w-3.5" /> Move
                </button>
                <button
                  type="button"
                  disabled={!canPlaceWall}
                  onClick={() => setInputMode(inputMode === 'wall_H' ? 'pawn' : 'wall_H')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold disabled:opacity-40 ${
                    inputMode === 'wall_H' && !isTerminal
                      ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Minus className="h-3.5 w-3.5" /> H-Wall
                </button>
                <button
                  type="button"
                  disabled={!canPlaceWall}
                  onClick={() => setInputMode(inputMode === 'wall_V' ? 'pawn' : 'wall_V')}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold disabled:opacity-40 ${
                    inputMode === 'wall_V' && !isTerminal
                      ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Minus className="h-3.5 w-3.5 rotate-90" /> V-Wall
                </button>
              </div>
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
                {match.state.ply} plies
                {historyOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {historyOpen && (
              <div className="h-36 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2 lg:h-44">
                {movePairs.length === 0 ? (
                  <p className="py-5 text-center text-xs text-[var(--pc-text-muted)]">
                    Match ready. Player 1 moves first.
                  </p>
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

          {/* Desktop Match Controls */}
          {!match.is_spectator && (
            <div className="hidden grid-cols-2 gap-2 pt-1 lg:grid">
              <button
                type="button"
                disabled={isTerminal || myDrawOfferSent}
                onClick={() => void sendDrawDecision('offer')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pc-text)] hover:border-[var(--pc-border-strong)] disabled:opacity-40"
              >
                <Handshake className="h-3.5 w-3.5" />
                {myDrawOfferSent ? 'Draw Offered' : 'Offer Draw'}
              </button>
              <button
                type="button"
                data-testid="online-resign-btn"
                disabled={isTerminal}
                onClick={() => setConfirmResignOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-40"
              >
                <Flag className="h-3.5 w-3.5" /> Resign
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Floating pointer-following barricade ghost during inventory drag */}
      <FloatingWallGhost
        drag={externalWallDrag}
        color={seatColors[match.state.currentPlayerIndex] ?? theme.p1Color}
      />

      {/* Premium Animated Match Result Modal */}
      {isTerminal && (
        <MatchResultModal
          open={resultModalOpen}
          playCelebration={modalPlayCelebration}
          onClose={() => setResultModalOpen(false)}
          matchKey={match.id}
          modeLabel={MODE_LABELS[match.mode] ?? 'Online Match'}
          status={match.status === 'cancelled' ? 'cancelled' : match.status === 'abandoned' ? 'abandoned' : 'finished'}
          winnerSeat={match.winner_seat}
          winReason={match.win_reason}
          viewerSeat={match.viewer_seat}
          isSpectator={match.is_spectator}
          isFourPlayer={isFourPlayer}
          isTimed={hasClock}
          participants={resultParticipants}
          totalPlies={match.state.ply}
          durationSec={match.duration_sec ?? null}
          ratingChanges={match.rating_changes ?? null}
          unlockedAchievements={match.unlocked_achievements ?? []}
          tournamentContext={match.tournament_context ?? null}
          rematch={match.rematch ?? null}
          replayMatchId={match.id}
          isPublicReplay={Boolean(match.is_public_replay)}
          onRequestRematch={() => void requestRematch('request')}
          onAcceptRematch={() => void acceptRematch()}
          onDeclineRematch={() => void declineRematch()}
          onCancelRematch={() => void cancelRematch()}
          onAnalyzeGame={
            onOpenReplay && match.status === 'finished'
              ? () => {
                  setResultModalOpen(false);
                  onOpenReplay(match.id, true);
                }
              : undefined
          }
          onWatchReplay={
            onOpenReplay && match.status === 'finished'
              ? () => {
                  setResultModalOpen(false);
                  onOpenReplay(match.id, false);
                }
              : undefined
          }
          onFindNewOpponent={
            canFindNewOpponent && onFindNewOpponent
              ? () => {
                  setResultModalOpen(false);
                  const mode = match.mode as 'quick' | 'ranked' | 'four_player';
                  const tc = match.time_control_sec || 300;
                  const inc = match.increment_sec || 3;
                  leaveMatch();
                  onFindNewOpponent(mode, tc, inc);
                }
              : undefined
          }
          onOpenTournamentBracket={
            match.tournament_context && onOpenTournamentBracket
              ? () => {
                  setResultModalOpen(false);
                  leaveMatch();
                  onOpenTournamentBracket();
                }
              : undefined
          }
          onBackToLobby={() => {
            setResultModalOpen(false);
            handleBack();
          }}
        />
      )}

      {/* Resign Confirmation Dialog */}
      {confirmResignOpen && !isTerminal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="resign-confirm-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--pc-text)]">Resign this online match?</h3>
            <p className="mt-1.5 text-xs text-[var(--pc-text-muted)]">
              This immediately awards the victory to your opponent and cannot be undone.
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
                  void resignOnline();
                }}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                Resign Match
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
