import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  Flag,
  Handshake,
  Link2,
  Minus,
  Move,
  RotateCcw,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { GameBoard } from '../components/GameBoard';
import { PlayerCard } from '../components/PlayerCard';
import { useOnlineStore } from '../stores/useOnlineStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { BOARD_THEMES } from '../themes/boardThemes';

interface OnlineMatchPageProps {
  onBackToLobby: () => void;
  onOpenSettings: () => void;
  onOpenReplay?: (matchId: string) => void;
}

export const OnlineMatchPage: React.FC<OnlineMatchPageProps> = ({
  onBackToLobby,
  onOpenSettings,
  onOpenReplay,
}) => {
  const {
    match,
    clocksMs,
    inputMode,
    pendingWall,
    submitting,
    backendOnline,
    errorToast,
    errorNonce,
    pollMatch,
    submitOnlineMove,
    confirmPendingWall,
    resignOnline,
    sendDrawDecision,
    requestRematch,
    leaveMatch,
    setInputMode,
    setPendingWall,
    tickLocalClock,
    clearError,
  } = useOnlineStore();

  const { boardTheme, soundEnabled, setSoundEnabled } = useSettingsStore();
  const theme = BOARD_THEMES[boardTheme];
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync match ID to URL for seamless page-reload reconnection
  useEffect(() => {
    if (!match) return;
    const url = new URL(window.location.href);
    url.searchParams.set('match', match.id);
    url.searchParams.delete('join');
    window.history.replaceState({}, '', url.toString());
  }, [match?.id]);

  // Adaptive HTTP Polling based on turn & status
  useEffect(() => {
    if (!match) return;
    const isMyTurn =
      !match.is_spectator &&
      match.status === 'playing' &&
      match.state.currentPlayerIndex === match.viewer_seat;

    const intervalMs =
      match.status === 'finished'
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
  }, [match?.id, match?.status, match?.state.currentPlayerIndex, match?.viewer_seat, match?.is_spectator, pollMatch]);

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

  if (!match) return null;

  const hasClock = match.time_control_sec > 0;
  const rotated = match.viewer_seat === 1;
  const topSeat = rotated ? 0 : 1;
  const bottomSeat = rotated ? 1 : 0;

  const isMyTurn =
    !match.is_spectator &&
    match.status === 'playing' &&
    match.state.currentPlayerIndex === match.viewer_seat;

  const myPlayer = match.viewer_seat !== null ? match.state.players[match.viewer_seat] : null;
  const canPlaceWall = isMyTurn && !submitting && (myPlayer?.wallsRemaining ?? 0) > 0;

  const incomingDrawOffer =
    !match.is_spectator &&
    match.status === 'playing' &&
    match.draw_offered_by_seat !== null &&
    match.draw_offered_by_seat !== match.viewer_seat;

  const myDrawOfferSent =
    !match.is_spectator &&
    match.draw_offered_by_seat !== null &&
    match.draw_offered_by_seat === match.viewer_seat;

  const winnerName =
    match.winner_seat !== null ? match.players[match.winner_seat]?.display_name : null;

  const handleBack = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('match');
    window.history.replaceState({}, '', url.toString());
    leaveMatch();
    onBackToLobby();
  };

  const copySpectateLink = () => {
    const link = `${window.location.origin}/?match=${match.id}`;
    void navigator.clipboard?.writeText(link);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-3 py-3 sm:px-5 lg:flex-row lg:items-start lg:gap-6 lg:py-5">
      {/* Left / Center Column */}
      <div className="flex flex-1 flex-col items-center gap-2.5">
        {/* Mobile header */}
        <div className="flex w-full max-w-[600px] items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Lobby
          </button>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">
            {backendOnline ? (
              <Wifi className="h-3.5 w-3.5 text-[#22C55E]" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            {match.mode.toUpperCase()} · v{match.state_version}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Spectator notice */}
        {match.is_spectator && (
          <div className="flex w-full max-w-[600px] items-center justify-between rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3.5 py-2 text-xs font-semibold text-[#22D3EE]">
            <span className="flex items-center gap-2">
              <Eye className="h-4 w-4" /> Spectating Live Match (Read-Only)
            </span>
            <span className="font-mono-num">v{match.state_version}</span>
          </div>
        )}

        {/* Incoming Draw Offer banner */}
        {incomingDrawOffer && (
          <div className="flex w-full max-w-[600px] items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-100">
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

        {/* Mobile Top Player */}
        <div className="w-full max-w-[600px] lg:hidden">
          <PlayerCard
            player={match.state.players[topSeat]}
            maxWalls={match.walls_per_player}
            isActive={match.status === 'playing' && match.state.currentPlayerIndex === topSeat}
            isWinner={match.winner_seat === topSeat}
            clockMs={clocksMs[topSeat]}
            hasClock={hasClock}
            color={topSeat === 0 ? theme.p1Color : theme.p2Color}
            compact
          />
        </div>

        {/* Error toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[600px] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200"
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
          disabled={!isMyTurn || submitting}
          rotated={rotated}
          errorNonce={errorNonce}
        />

        {/* Touch Wall Confirmation Bar */}
        {pendingWall && isMyTurn && (
          <div className="flex w-full max-w-[600px] items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 px-3.5 py-2">
            <span className="text-xs font-medium text-[var(--pc-text)]">
              Previewing {pendingWall.orientation === 'H' ? 'Horizontal' : 'Vertical'} wall
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingWall(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pc-text-muted)]"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmPendingWall()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-semibold text-white"
              >
                <Check className="h-3.5 w-3.5" /> Place Wall
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Player + Controls */}
        <div className="w-full max-w-[600px] space-y-2.5 lg:hidden">
          <PlayerCard
            player={match.state.players[bottomSeat]}
            maxWalls={match.walls_per_player}
            isActive={match.status === 'playing' && match.state.currentPlayerIndex === bottomSeat}
            isWinner={match.winner_seat === bottomSeat}
            clockMs={clocksMs[bottomSeat]}
            hasClock={hasClock}
            color={bottomSeat === 0 ? theme.p1Color : theme.p2Color}
            compact
          />

          {!match.is_spectator && (
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => setInputMode('pawn')}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold ${
                  inputMode === 'pawn'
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
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold disabled:opacity-40 ${
                  inputMode === 'wall_H'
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
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold disabled:opacity-40 ${
                  inputMode === 'wall_V'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
                }`}
              >
                <Minus className="h-4 w-4 rotate-90" /> V-Wall
              </button>
              <button
                type="button"
                onClick={() =>
                  match.status === 'finished' ? void requestRematch() : void resignOnline()
                }
                className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 text-[11px] font-semibold text-[var(--pc-text-muted)]"
              >
                {match.status === 'finished' ? (
                  <>
                    <RotateCcw className="h-4 w-4 text-[#22C55E]" /> Rematch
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
      <aside className="flex w-full flex-col gap-3.5 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 lg:w-[360px] lg:shrink-0">
        <div className="hidden items-center justify-between border-b border-[var(--pc-border)] pb-3 lg:flex">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-4 w-4" /> Lobby
          </button>

          <div className="flex items-center gap-1.5">
            <span
              data-testid="online-sync-badge"
              className="font-mono-num inline-flex items-center gap-1 rounded-full border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2 py-0.5 text-[10px] font-semibold text-[var(--pc-text-muted)]"
            >
              {backendOnline ? (
                <Wifi className="h-3 w-3 text-[#22C55E]" />
              ) : (
                <WifiOff className="h-3 w-3 text-amber-400" />
              )}
              v{match.state_version}
            </span>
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
              onClick={onOpenSettings}
              className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Player Cards */}
        <div className="hidden space-y-2.5 lg:block">
          <PlayerCard
            player={{
              ...match.state.players[topSeat],
              name: `${match.players[topSeat].display_name} (${match.players[topSeat].elo_rating})`,
            }}
            maxWalls={match.walls_per_player}
            isActive={match.status === 'playing' && match.state.currentPlayerIndex === topSeat}
            isWinner={match.winner_seat === topSeat}
            clockMs={clocksMs[topSeat]}
            hasClock={hasClock}
            color={topSeat === 0 ? theme.p1Color : theme.p2Color}
          />
          <PlayerCard
            player={{
              ...match.state.players[bottomSeat],
              name: `${match.players[bottomSeat].display_name} (${match.players[bottomSeat].elo_rating})`,
            }}
            maxWalls={match.walls_per_player}
            isActive={match.status === 'playing' && match.state.currentPlayerIndex === bottomSeat}
            isWinner={match.winner_seat === bottomSeat}
            clockMs={clocksMs[bottomSeat]}
            hasClock={hasClock}
            color={bottomSeat === 0 ? theme.p1Color : theme.p2Color}
          />
        </div>

        {/* Result Banner */}
        {match.status === 'finished' && (
          <div
            data-testid="online-match-result"
            className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-[#22C55E]">
              <Sparkles className="h-4 w-4" />
              {winnerName ? `${winnerName} wins!` : 'Match Drawn'}
            </div>
            <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
              {match.win_reason === 'goal_reached' && 'Reached the opposite goal edge.'}
              {match.win_reason === 'resignation' && 'Victory by resignation.'}
              {match.win_reason === 'timeout' && 'Victory on time.'}
              {match.win_reason === 'draw_agreement' && 'Ended by mutual draw agreement.'}
              {' · '}
              {match.state.ply} plies played.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {!match.is_spectator && (
                <button
                  type="button"
                  data-testid="online-rematch-btn"
                  onClick={() => void requestRematch()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-3 py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {match.rematch_requested_by_seat === match.viewer_seat
                    ? 'Waiting for opponent…'
                    : match.rematch_requested_by_seat !== null
                      ? 'Accept Rematch'
                      : 'Request Rematch'}
                </button>
              )}
              {onOpenReplay && (
                <button
                  type="button"
                  data-testid="online-open-replay-btn"
                  onClick={() => onOpenReplay(match.id)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-3 py-2 text-xs font-bold text-[#22D3EE] hover:bg-[#22D3EE]/20"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Analyze in Replay Studio
                </button>
              )}
            </div>
          </div>
        )}

        {/* Desktop Input Mode Switcher */}
        {!match.is_spectator && (
          <div className="hidden space-y-2 lg:block">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
              <span>{isMyTurn ? 'Your Turn' : "Opponent's Turn"}</span>
              <span className="font-normal normal-case">H / V for walls</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!isMyTurn}
                onClick={() => setInputMode('pawn')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold disabled:opacity-40 ${
                  inputMode === 'pawn'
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
                  inputMode === 'wall_H'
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
                  inputMode === 'wall_V'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-elevated)]/60 text-[var(--pc-text-muted)]'
                }`}
              >
                <Minus className="h-3.5 w-3.5 rotate-90" /> V-Wall
              </button>
            </div>
          </div>
        )}

        {/* Move History */}
        <div className="flex flex-1 flex-col">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <span>Authoritative Move Log</span>
            <span className="font-mono-num">{match.state.ply} plies</span>
          </div>
          <div className="h-44 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2 lg:h-52">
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
        </div>

        {/* Desktop Match Controls */}
        {!match.is_spectator && (
          <div className="hidden grid-cols-2 gap-2 pt-1 lg:grid">
            <button
              type="button"
              disabled={match.status !== 'playing' || myDrawOfferSent}
              onClick={() => void sendDrawDecision('offer')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-semibold text-[var(--pc-text)] hover:border-[var(--pc-border-strong)] disabled:opacity-40"
            >
              <Handshake className="h-3.5 w-3.5" />
              {myDrawOfferSent ? 'Draw Offered' : 'Offer Draw'}
            </button>
            <button
              type="button"
              data-testid="online-resign-btn"
              disabled={match.status !== 'playing'}
              onClick={() => void resignOnline()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-40"
            >
              <Flag className="h-3.5 w-3.5" /> Resign
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
