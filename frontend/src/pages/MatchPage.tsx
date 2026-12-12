import React, { useEffect, useMemo } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Compass,
  Flag,
  Handshake,
  Minus,
  Move,
  RotateCcw,
  Settings,
  Sparkles,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getAllShortestDistances } from '../game-engine';
import { GameBoard } from '../components/GameBoard';
import { PlayerCard } from '../components/PlayerCard';
import { useGameStore } from '../stores/useGameStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { BOARD_THEMES } from '../themes/boardThemes';

interface MatchPageProps {
  onBackToLobby: () => void;
  onOpenSettings: () => void;
}

export const MatchPage: React.FC<MatchPageProps> = ({ onBackToLobby, onOpenSettings }) => {
  const {
    setup,
    game,
    inputMode,
    pendingWall,
    clocksMs,
    isAIThinking,
    aiMeta,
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
    soundEnabled,
    setSoundEnabled,
    autoRotateLocal,
    showShortestPath,
    setShowShortestPath,
  } = useSettingsStore();

  const theme = BOARD_THEMES[boardTheme];
  const hasClock = setup.timeControl.initialSeconds > 0;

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

  const currentPlayer = game.players[game.currentPlayerIndex];
  const canPlaceWall =
    game.status === 'playing' && !isAIThinking && (currentPlayer?.wallsRemaining ?? 0) > 0;

  const winner = game.winnerId !== null ? game.players[game.winnerId] : null;

  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-3 py-3 sm:px-5 lg:flex-row lg:items-start lg:gap-6 lg:py-5">
      {/* Left / Center Column: Board + Mobile Player Bars */}
      <div className="flex flex-1 flex-col items-center gap-2.5">
        {/* Top bar (Mobile quick header) */}
        <div className="flex w-full max-w-[600px] items-center justify-between lg:hidden">
          <button
            type="button"
            onClick={onBackToLobby}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--pc-text)] hover:border-[var(--pc-border-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Lobby
          </button>
          <span className="text-xs font-semibold text-[var(--pc-text-muted)]">
            {setup.boardSize}×{setup.boardSize} · {setup.timeControl.label}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Board settings"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1.5 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Opponent Card */}
        <div className="w-full max-w-[600px] lg:hidden">
          <PlayerCard
            player={game.players[topPlayerIdx]}
            maxWalls={setup.wallsPerPlayer}
            isActive={game.status === 'playing' && game.currentPlayerIndex === topPlayerIdx}
            isWinner={game.winnerId === topPlayerIdx}
            isThinking={isAIThinking && topPlayerIdx === 1}
            clockMs={clocksMs[topPlayerIdx]}
            hasClock={hasClock}
            shortestDistance={
              showShortestPath || game.status === 'finished' ? distances[topPlayerIdx] : undefined
            }
            color={topPlayerIdx === 0 ? theme.p1Color : theme.p2Color}
            compact
          />
        </div>

        {/* Invalid Move Toast */}
        {errorToast && (
          <div
            role="alert"
            className="flex w-full max-w-[600px] items-center justify-between gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-medium text-red-200"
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

        {/* Centerpiece Interactive GameBoard */}
        <GameBoard
          game={game}
          inputMode={inputMode}
          pendingWall={pendingWall}
          onMove={submitMove}
          onSelectPendingWall={setPendingWall}
          onSetInputMode={setInputMode}
          onUndo={undo}
          disabled={isAIThinking}
          rotated={rotated}
          errorNonce={errorNonce}
          highlightShortestPath={showShortestPath || game.status === 'finished'}
        />

        {/* Touch Wall Confirmation Bar */}
        {pendingWall && game.status === 'playing' && (
          <div className="flex w-full max-w-[600px] items-center justify-between gap-2 rounded-xl border border-[#8B5CF6]/50 bg-[#8B5CF6]/15 px-3.5 py-2">
            <span className="text-xs font-medium text-[var(--pc-text)]">
              Previewing {pendingWall.orientation === 'H' ? 'Horizontal' : 'Vertical'} wall
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingWall(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
              >
                <X className="h-3.5 w-3.5" /> Cancel
              </button>
              <button
                type="button"
                onClick={confirmPendingWall}
                className="inline-flex items-center gap-1 rounded-lg bg-[#8B5CF6] px-3 py-1 text-xs font-semibold text-white hover:bg-[#7C3AED]"
              >
                <Check className="h-3.5 w-3.5" /> Place Wall
              </button>
            </div>
          </div>
        )}

        {/* Mobile Bottom Player Card + Touch Wall Controls */}
        <div className="w-full max-w-[600px] space-y-2.5 lg:hidden">
          <PlayerCard
            player={game.players[bottomPlayerIdx]}
            maxWalls={setup.wallsPerPlayer}
            isActive={game.status === 'playing' && game.currentPlayerIndex === bottomPlayerIdx}
            isWinner={game.winnerId === bottomPlayerIdx}
            isThinking={isAIThinking && bottomPlayerIdx === 1}
            clockMs={clocksMs[bottomPlayerIdx]}
            hasClock={hasClock}
            shortestDistance={
              showShortestPath || game.status === 'finished' ? distances[bottomPlayerIdx] : undefined
            }
            color={bottomPlayerIdx === 0 ? theme.p1Color : theme.p2Color}
            compact
          />

          {/* Mobile action bar */}
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => setInputMode('pawn')}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition ${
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
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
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
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition disabled:opacity-40 ${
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
              disabled={game.moveHistory.length === 0}
              onClick={undo}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 text-[11px] font-semibold text-[var(--pc-text-muted)] disabled:opacity-40"
            >
              <Undo2 className="h-4 w-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={() => (game.status === 'finished' ? rematch() : resign())}
              className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 text-[11px] font-semibold text-[var(--pc-text-muted)]"
            >
              {game.status === 'finished' ? (
                <>
                  <RotateCcw className="h-4 w-4 text-[#22C55E]" />
                  Rematch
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

      {/* Right Column: Desktop Match Control Panel */}
      <aside className="flex w-full flex-col gap-3.5 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 lg:w-[360px] lg:shrink-0">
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
              onClick={onOpenSettings}
              title="Settings & Board Themes"
              className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop Player Cards */}
        <div className="hidden space-y-2.5 lg:block">
          <PlayerCard
            player={game.players[topPlayerIdx]}
            maxWalls={setup.wallsPerPlayer}
            isActive={game.status === 'playing' && game.currentPlayerIndex === topPlayerIdx}
            isWinner={game.winnerId === topPlayerIdx}
            isThinking={isAIThinking && topPlayerIdx === 1}
            clockMs={clocksMs[topPlayerIdx]}
            hasClock={hasClock}
            shortestDistance={
              showShortestPath || game.status === 'finished' ? distances[topPlayerIdx] : undefined
            }
            color={topPlayerIdx === 0 ? theme.p1Color : theme.p2Color}
          />
          <PlayerCard
            player={game.players[bottomPlayerIdx]}
            maxWalls={setup.wallsPerPlayer}
            isActive={game.status === 'playing' && game.currentPlayerIndex === bottomPlayerIdx}
            isWinner={game.winnerId === bottomPlayerIdx}
            isThinking={isAIThinking && bottomPlayerIdx === 1}
            clockMs={clocksMs[bottomPlayerIdx]}
            hasClock={hasClock}
            shortestDistance={
              showShortestPath || game.status === 'finished' ? distances[bottomPlayerIdx] : undefined
            }
            color={bottomPlayerIdx === 0 ? theme.p1Color : theme.p2Color}
          />
        </div>

        {/* Match Result Banner */}
        {game.status === 'finished' && (
          <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 p-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#22C55E]">
              <Sparkles className="h-4 w-4" />
              {winner ? `${winner.name} wins!` : 'Match Drawn'}
            </div>
            <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
              {game.winReason === 'goal_reached' && 'Reached the opposite goal edge.'}
              {game.winReason === 'resignation' && 'Victory by resignation.'}
              {game.winReason === 'timeout' && 'Victory on time.'}
              {game.winReason === 'draw_agreement' && 'Ended by mutual draw agreement.'}
              {' · '}
              {game.ply} plies played.
            </p>
            <button
              type="button"
              onClick={rematch}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Play Rematch
            </button>
          </div>
        )}

        {/* Desktop Input Mode Switcher */}
        <div className="hidden space-y-2 lg:block">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <span>Action Mode</span>
            <span className="font-normal normal-case">Hover grooves or press H / V</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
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

        {/* AI Telemetry pill (when playing vs Computer) */}
        {setup.mode === 'computer' && aiMeta && (
          <div className="flex items-center justify-between rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3 py-1.5 text-[11px] text-[var(--pc-text-muted)]">
            <span>PathBot search</span>
            <span className="font-mono-num">
              depth {aiMeta.depth} · {aiMeta.nodes} nodes · {aiMeta.elapsedMs}ms
            </span>
          </div>
        )}

        {/* Move History */}
        <div className="flex flex-1 flex-col">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <span>Move History</span>
            <span className="font-mono-num">{game.ply} plies</span>
          </div>
          <div className="h-40 overflow-y-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-2 lg:h-52">
            {movePairs.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--pc-text-muted)]">
                No moves yet. Click a highlighted square or hover between cells to place a wall.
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

        {/* Desktop Bottom Controls */}
        <div className="hidden grid-cols-3 gap-2 pt-1 lg:grid">
          <button
            type="button"
            disabled={game.moveHistory.length === 0}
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
            onClick={() => resign()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 transition hover:bg-red-500/20 disabled:opacity-40"
          >
            <Flag className="h-3.5 w-3.5" /> Resign
          </button>
        </div>
      </aside>
    </div>
  );
};
