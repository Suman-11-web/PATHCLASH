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
  History,
  Link2,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  RefreshCw,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { getAllShortestDistances, validateMove } from '../game-engine';
import type { WallAnchor } from '../game-engine/boardGeometry';
import { detectOpening } from '../game-engine/openings';
import type { MoveAction, WallOrientation } from '../game-engine/types';
import { AmbientEmojiFlow, type AmbientReactionEvent } from '../components/AmbientEmojiFlow';
import { FloatingWallGhost } from '../components/FloatingWallGhost';
import { GameBoard } from '../components/GameBoard';
import { MatchEmoteBar } from '../components/MatchEmoteBar';
import { MatchResultModal, type MatchResultParticipant } from '../components/MatchResultModal';
import { PlayerCard } from '../components/PlayerCard';
import { soundManager } from '../services/sound';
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
  const match = useOnlineStore((s) => s.match);
  const clocksMs = useOnlineStore((s) => s.clocksMs);
  const reactions = useOnlineStore((s) => s.reactions);
  const inputMode = useOnlineStore((s) => s.inputMode);
  const pendingWall = useOnlineStore((s) => s.pendingWall);
  const submitting = useOnlineStore((s) => s.submitting);
  const backendOnline = useOnlineStore((s) => s.backendOnline);
  const reconnecting = useOnlineStore((s) => s.reconnecting);
  const errorToast = useOnlineStore((s) => s.errorToast);
  const errorNonce = useOnlineStore((s) => s.errorNonce);
  const pollMatch = useOnlineStore((s) => s.pollMatch);
  const submitOnlineMove = useOnlineStore((s) => s.submitOnlineMove);
  const resignOnline = useOnlineStore((s) => s.resignOnline);
  const sendDrawDecision = useOnlineStore((s) => s.sendDrawDecision);
  const requestRematch = useOnlineStore((s) => s.requestRematch);
  const acceptRematch = useOnlineStore((s) => s.acceptRematch);
  const declineRematch = useOnlineStore((s) => s.declineRematch);
  const cancelRematch = useOnlineStore((s) => s.cancelRematch);
  const sendReaction = useOnlineStore((s) => s.sendReaction);
  const leaveMatch = useOnlineStore((s) => s.leaveMatch);
  const setInputMode = useOnlineStore((s) => s.setInputMode);
  const setPendingWall = useOnlineStore((s) => s.setPendingWall);
  const tickLocalClock = useOnlineStore((s) => s.tickLocalClock);
  const clearError = useOnlineStore((s) => s.clearError);

  const boardTheme = useSettingsStore((s) => s.boardTheme);
  const pawnColorPreset = useSettingsStore((s) => s.pawnColorPreset);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const setSoundEnabled = useSettingsStore((s) => s.setSoundEnabled);

  const theme = BOARD_THEMES[boardTheme];
  const seatColors = PAWN_COLOR_PRESETS[pawnColorPreset]?.colors ?? [
    theme.p1Color,
    theme.p2Color,
    '#F59E0B',
    '#F43F5E',
  ];

  const [copiedLink, setCopiedLink] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [desktopHistoryOpen, setDesktopHistoryOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const autoOpenedMatchesRef = useRef<Set<string>>(new Set());
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [modalPlayCelebration, setModalPlayCelebration] = useState(false);
  const [premove, setPremove] = useState<MoveAction | null>(null);

  const isTerminalNow = !match || match.status !== 'playing';
  const isMyTurnNow =
    Boolean(match) &&
    !match!.is_spectator &&
    !isTerminalNow &&
    match!.state.currentPlayerIndex === match!.viewer_seat;
  const myPlayerNow =
    match && match.viewer_seat !== null ? match.state.players[match.viewer_seat] : null;
  const canPlaceWallNow = isMyTurnNow && !submitting && (myPlayerNow?.wallsRemaining ?? 0) > 0;

  const handleTapWallControl = useCallback(
    (orientation: WallOrientation) => {
      if (!canPlaceWallNow) return;
      const targetMode = orientation === 'H' ? 'wall_H' : 'wall_V';
      setInputMode(inputMode === targetMode ? 'pawn' : targetMode);
    },
    [canPlaceWallNow, inputMode, setInputMode]
  );

  const { externalWallDrag, startWallDrag } = useInventoryWallDrag({
    defaultOrientation: inputMode === 'wall_H' ? 'H' : inputMode === 'wall_V' ? 'V' : null,
    disabled: !canPlaceWallNow,
    onTapOrientation: handleTapWallControl,
  });

  // Stable move callback so React.memo(GameBoard) is not defeated by 150ms clock ticks
  const handleOnlineMove = useCallback(
    (action: MoveAction) => {
      void submitOnlineMove(action);
    },
    [submitOnlineMove]
  );

  // Immediate commit on drag release — ZERO confirmation panel
  const handleExternalWallDrop = useCallback(
    (wall: WallAnchor | null) => {
      if (!wall) return;
      void submitOnlineMove({ type: 'wall', wall });
    },
    [submitOnlineMove]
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

  // Adaptive HTTP Polling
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

  // Smooth local clock countdown between server syncs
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

  const lastTickSecRef = useRef<number | null>(null);
  const activeTickMs = match ? (clocksMs[match.state.currentPlayerIndex] ?? 0) : 0;
  useEffect(() => {
    if (!match || match.status !== 'playing' || match.time_control_sec <= 0 || match.state.ply === 0) {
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
  }, [match?.id, match?.status, match?.time_control_sec, match?.state.ply, activeTickMs]);

  const liveDistances = useMemo(
    () => (match ? getAllShortestDistances(match.state) : []),
    [match?.state]
  );

  const detectedOpening = useMemo(
    () => (match ? detectOpening(match.state) : null),
    [match?.state]
  );

  // Clear premove on match change or terminal state
  useEffect(() => {
    setPremove(null);
  }, [match?.id, isTerminalNow]);

  // Auto-fire queued Bullet/Blitz premove the instant viewer's turn begins
  useEffect(() => {
    if (!match || !isMyTurnNow || submitting || !premove) return;
    const queued = premove;
    setPremove(null);
    const check = validateMove(match.state, queued);
    if (check.valid) {
      void submitOnlineMove(queued);
    }
  }, [match, isMyTurnNow, submitting, premove, submitOnlineMove]);

  const ambientEvents = useMemo<AmbientReactionEvent[]>(() => {
    if (!match) return [];
    const is4P = match.player_count === 4 || match.state.players.length === 4;
    const isRot = !is4P && match.viewer_seat === 1;
    const myBottomSeat = isRot ? 1 : 0;
    return reactions.map((r) => ({
      id: `${match.id}-${r.seq}`,
      emoji: r.emoji,
      label: r.label,
      senderName: r.sender_name,
      direction: r.seat === myBottomSeat ? 'up' : 'down',
    }));
  }, [match?.id, match?.player_count, match?.viewer_seat, match?.state.players.length, reactions]);

  useEffect(() => {
    if (!errorToast) return;
    const t = window.setTimeout(() => clearError(), 3000);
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

  const isMyTurn = isMyTurnNow;
  const canPlaceWall = canPlaceWallNow;
  const activeSeatColor = seatColors[match.state.currentPlayerIndex] ?? theme.p1Color;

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
      : submitting
        ? 'Move submitted…'
        : match.is_spectator
          ? `${match.players[match.state.currentPlayerIndex]?.display_name ?? 'Player'}'s Turn`
          : isMyTurn
            ? inputMode === 'wall_H'
              ? 'Horizontal wall · tap gap'
              : inputMode === 'wall_V'
                ? 'Vertical wall · tap gap'
                : 'Your Turn'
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

  const renderWallControls = (compact = false) => (
    <div className="grid grid-cols-2 gap-2" data-testid={compact ? 'mobile-wall-controls' : 'desktop-wall-controls'}>
      <button
        type="button"
        data-testid={compact ? 'wall-control-h' : 'desktop-wall-control-h'}
        disabled={!canPlaceWall}
        onPointerDown={(e) => startWallDrag(e, 'H')}
        aria-pressed={inputMode === 'wall_H'}
        title="Tap to select or drag onto board (Shortcut: H)"
        className={`flex touch-none select-none cursor-grab items-center justify-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40 ${
          inputMode === 'wall_H' && !isTerminal
            ? 'border-[#22D3EE] bg-[#22D3EE]/18 text-[var(--pc-text)] shadow-[0_0_16px_rgba(34,211,238,0.2)]'
            : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text)] hover:border-[#22D3EE]/50 hover:bg-[var(--pc-elevated)]'
        }`}
      >
        <span
          className="inline-block h-1.5 w-7 shrink-0 rounded-full"
          style={{ backgroundColor: inputMode === 'wall_H' ? '#22D3EE' : activeSeatColor }}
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
          inputMode === 'wall_V' && !isTerminal
            ? 'border-[#22D3EE] bg-[#22D3EE]/18 text-[var(--pc-text)] shadow-[0_0_16px_rgba(34,211,238,0.2)]'
            : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text)] hover:border-[#22D3EE]/50 hover:bg-[var(--pc-elevated)]'
        }`}
      >
        <span
          className="inline-block h-5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: inputMode === 'wall_V' ? '#22D3EE' : activeSeatColor }}
        />
        <span>Vertical</span>
      </button>
    </div>
  );

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[1280px] flex-col justify-center gap-2 overflow-x-clip px-2.5 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4 lg:flex-row lg:items-center lg:gap-6 lg:py-3">
      <AmbientEmojiFlow events={ambientEvents} />
      {/* Center Gameplay Stage */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-2">
        {/* Mobile Minimal Header */}
        <div className="flex w-full max-w-[min(560px,100%)] items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Lobby
          </button>
          <span
            data-testid="mobile-turn-status"
            className={`inline-flex items-center gap-1.5 truncate px-2 text-xs font-semibold ${
              isTerminal
                ? 'text-amber-300'
                : inputMode !== 'pawn'
                  ? 'text-[#22D3EE]'
                  : 'text-[var(--pc-text-muted)]'
            }`}
          >
            {isTerminal ? (
              <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : backendOnline && !reconnecting ? (
              <Wifi className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            )}
            <span className="truncate">{turnStatusLabel}</span>
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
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
              onClick={() => {
                void copySpectateLink();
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
          </div>
        )}

        {/* Compact Match Complete Banner when modal is dismissed */}
        {isTerminal && !resultModalOpen && (
          <div
            data-testid="match-complete-banner"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-1.5 text-xs font-semibold text-amber-100"
          >
            <span className="flex items-center gap-2 truncate">
              <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" />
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
              className="shrink-0 rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              View Results
            </button>
          </div>
        )}

        {/* Reconnecting indicator */}
        {reconnecting && !isTerminal && (
          <div
            data-testid="online-reconnecting-banner"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            Connection interrupted — reconnecting…
          </div>
        )}

        {/* Spectator notice + Live Shortest-Path Advantage Bar */}
        {match.is_spectator && (
          <div className="w-full max-w-[min(680px,100%)] space-y-1.5 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3 py-2 text-xs font-semibold text-[#22D3EE]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Eye className="h-3.5 w-3.5" /> {isTerminal ? 'Match Complete (Spectator)' : 'Spectating Live Match'}
              </span>
              {(match.spectator_count ?? 0) > 0 && (
                <span className="font-mono-num text-[11px]">{match.spectator_count} watching</span>
              )}
            </div>
            {!isFourPlayer && liveDistances.length >= 2 && liveDistances[0] >= 0 && liveDistances[1] >= 0 && (() => {
              const d0 = liveDistances[0];
              const d1 = liveDistances[1];
              const diff = d1 - d0;
              const pctP0 = Math.max(12, Math.min(88, 50 + diff * 9));
              const leader =
                diff === 0
                  ? 'Even race'
                  : diff > 0
                    ? `${match.players[0]?.display_name ?? 'P1'} +${diff} step${diff === 1 ? '' : 's'}`
                    : `${match.players[1]?.display_name ?? 'P2'} +${Math.abs(diff)} step${Math.abs(diff) === 1 ? '' : 's'}`;
              return (
                <div className="space-y-1" data-testid="spectator-advantage-bar">
                  <div className="flex items-center justify-between text-[10px] font-bold text-[var(--pc-text)]">
                    <span>{match.players[0]?.display_name}: {d0} steps</span>
                    <span className="text-[var(--pc-accent-2)]">{leader}</span>
                    <span>{match.players[1]?.display_name}: {d1} steps</span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--pc-surface)]">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${pctP0}%`, backgroundColor: seatColors[0] ?? '#8B5CF6' }}
                    />
                    <div
                      className="h-full flex-1 transition-all duration-300"
                      style={{ backgroundColor: seatColors[1] ?? '#22D3EE' }}
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Head-to-Head Rivalry Counter (2P Online Matches) */}
        {!isFourPlayer && match.head_to_head && match.head_to_head.total > 0 && (
          <div
            data-testid="h2h-rivalry-badge"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold text-[var(--pc-text)]"
          >
            <span className="text-[var(--pc-muted)]">Head-to-Head Rivalry</span>
            <span className="font-mono-num font-bold">
              {match.players[bottomSeat]?.display_name}: {bottomSeat === 0 ? match.head_to_head.p1_wins : match.head_to_head.p2_wins} – {topSeat === 0 ? match.head_to_head.p1_wins : match.head_to_head.p2_wins} :{match.players[topSeat]?.display_name}
              {match.head_to_head.draws > 0 ? ` (${match.head_to_head.draws}D)` : ''}
            </span>
          </div>
        )}

        {/* Incoming Rematch Request Banner (visible when modal dismissed) */}
        {rematchPendingFromOther && !resultModalOpen && (
          <div className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)]">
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

        {/* Incoming Draw Offer */}
        {incomingDrawOffer && (
          <div className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-100">
            <span>Opponent offered a draw.</span>
            <div className="flex items-center gap-1.5">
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

        {/* Mobile Compact Side-by-Side Player Cards ABOVE Board (2-col for 2P, 2x2 for 4P) */}
        <div
          className="grid w-full max-w-[min(560px,100%)] grid-cols-2 gap-1.5 lg:hidden"
          data-testid="mobile-player-cards"
        >
          {isFourPlayer ? (
            match.state.players.map((pl, idx) => (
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
                compact
              />
            ))
          ) : (
            <>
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
                compact
              />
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
            </>
          )}
        </div>

        {/* Error toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[min(680px,100%)] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-400" />
              {errorToast}
            </span>
            <button type="button" onClick={clearError}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Live Opening & Premove Status Pill */}
        {(detectedOpening || premove) && (
          <div className="flex w-full max-w-[min(680px,100%)] flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
            {detectedOpening ? (
              <span
                data-testid="opening-badge"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/10 px-2.5 py-0.5 font-semibold text-[var(--pc-text)]"
              >
                <span>{detectedOpening.badge}</span>
                <span>{detectedOpening.name}</span>
              </span>
            ) : <span />}
            {premove && (
              <span
                data-testid="premove-pill"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-300"
              >
                ⚡ Premove queued
                <button
                  type="button"
                  onClick={() => setPremove(null)}
                  className="ml-1 underline hover:text-white"
                >
                  Cancel
                </button>
              </span>
            )}
          </div>
        )}

        {/* Centerpiece GameBoard */}
        <GameBoard
          game={match.state}
          inputMode={inputMode}
          pendingWall={pendingWall}
          onMove={handleOnlineMove}
          onSelectPendingWall={setPendingWall}
          onSetInputMode={setInputMode}
          disabled={!isMyTurn || submitting || isTerminal}
          isSubmitting={submitting}
          rotated={rotated}
          errorNonce={errorNonce}
          externalWallDrag={externalWallDrag}
          onExternalWallDrop={handleExternalWallDrop}
          allowPremove={!match.is_spectator && !isMyTurn && !isTerminal && match.time_control_sec > 0 && match.time_control_sec <= 300}
          premove={premove}
          onSelectPremove={setPremove}
          premoveSeat={match.viewer_seat}
          className={
            focusMode
              ? 'max-w-[min(800px,calc(100dvh-48px))]'
              : 'max-w-[min(560px,calc(100dvh-235px))] lg:max-w-[min(720px,calc(100dvh-56px))]'
          }
        />

        {/* Mobile Wall Controls + Compact Actions BELOW Board */}
        {!match.is_spectator && (
          <div className="w-full max-w-[min(560px,100%)] space-y-2 lg:hidden">
            {renderWallControls(true)}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={isTerminal || myDrawOfferSent}
                onClick={() => void sendDrawDecision('offer')}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 text-[11px] font-semibold text-[var(--pc-text)] disabled:opacity-40"
              >
                <Handshake className="h-3.5 w-3.5" /> {myDrawOfferSent ? 'Offered' : 'Draw'}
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
                onClick={() => (isTerminal ? handleReopenResults() : setConfirmResignOpen(true))}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] py-1.5 text-[11px] font-semibold text-[var(--pc-text-muted)]"
              >
                {isTerminal ? (
                  <>
                    <Trophy className="h-3.5 w-3.5 text-amber-400" /> Results
                  </>
                ) : (
                  <>
                    <Flag className="h-3.5 w-3.5 text-red-400" /> Resign
                  </>
                )}
              </button>
            </div>

            <MatchEmoteBar
              onSend={(emoji, label) => void sendReaction(emoji, label)}
              disabled={isTerminal}
              compact
            />

            {mobileHistoryOpen && (
              <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2">
                {movePairs.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--pc-text-muted)]">
                    Match ready. Player 1 moves first.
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
        )}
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
          <div className="flex items-center justify-between border-b border-[var(--pc-border)] pb-2.5">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-bold text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Lobby
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowDiagnostics((d) => !d)}
                title={isTerminal ? 'Match Complete' : backendOnline ? 'Connected' : 'Reconnecting'}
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
                <span>{isTerminal ? 'Complete' : reconnecting ? 'Reconnecting' : 'Live'}</span>
                <span className={showDiagnostics ? 'font-mono-num' : 'sr-only'}>
                  v{match.state_version}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void copySpectateLink()}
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
                title="Board Studio"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Status line */}
          <div className="flex items-center justify-between rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2.5 py-1.5 text-xs font-semibold">
            <span data-testid="desktop-turn-status" className="text-[var(--pc-text)]">
              {turnStatusLabel}
            </span>
            <span className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
              {MODE_LABELS[match.mode] ?? 'Online'}
            </span>
          </div>

          {/* Opponent Card (Top) or 4P Cards */}
          <div className="space-y-2">
            {isFourPlayer ? (
              <div className="grid grid-cols-2 gap-1.5">
                {match.state.players.map((pl, idx) => (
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
                    compact
                  />
                ))}
              </div>
            ) : (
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
                eloRating={match.players[topSeat]?.elo_rating}
                color={seatColors[topSeat] ?? theme.p1Color}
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
                {match.state.ply} plies
                {desktopHistoryOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </span>
            </button>
            {desktopHistoryOpen && (
              <div className="h-44 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2">
                {movePairs.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--pc-text-muted)]">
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

          {/* Local Player Card (Bottom, 2P) */}
          {!isFourPlayer && (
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
              eloRating={match.players[bottomSeat]?.elo_rating}
              color={seatColors[bottomSeat] ?? theme.p1Color}
            />
          )}

          {/* Reopen Results Action when completed */}
          {isTerminal && (
            <button
              type="button"
              onClick={handleReopenResults}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
            >
              <Trophy className="h-4 w-4 text-amber-300" /> View Match Results
            </button>
          )}

          {/* Only 2 Primary Wall Controls (Tap or Drag) */}
          {!match.is_spectator && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
                <span>Place Wall (Tap or Drag)</span>
                <span className="font-normal normal-case">H / V · R · Esc</span>
              </div>
              {renderWallControls(false)}
            </div>
          )}

          {!match.is_spectator && (
            <MatchEmoteBar
              onSend={(emoji, label) => void sendReaction(emoji, label)}
              disabled={isTerminal}
              compact
            />
          )}

          {/* Desktop Match Controls */}
          {!match.is_spectator && (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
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

      {/* Floating pointer-following barricade ghost during wall drag */}
      <FloatingWallGhost
        drag={externalWallDrag}
        color={activeSeatColor}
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
          finalGameState={match.state}
          openingName={detectedOpening?.name ?? null}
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
