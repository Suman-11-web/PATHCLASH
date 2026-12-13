import React, { useMemo, useState } from 'react';
import {
  Compass,
  Cpu,
  Download,
  Play,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { computeAIMove } from '../ai/engine';
import { evaluateState } from '../ai/evaluate';
import type { AIDifficulty } from '../ai/types';
import { GameBoard } from './GameBoard';
import {
  createInitialState,
  getAllShortestDistances,
  validateWallPlacement,
} from '../game-engine';
import type { BoardSize, GameState, MoveAction, WallOrientation } from '../game-engine/types';
import { copyToClipboard } from '../services/debug';
import { useGameStore } from '../stores/useGameStore';

interface StrategySandboxProps {
  onLaunchMatch: () => void;
}

type EditorTool = 'move_p0' | 'move_p1' | 'move_p2' | 'move_p3' | 'wall_H' | 'wall_V';

export const StrategySandbox: React.FC<StrategySandboxProps> = ({ onLaunchMatch }) => {
  const startCustomState = useGameStore((s) => s.startCustomState);

  const [playerCount, setPlayerCount] = useState<2 | 4>(2);
  const [boardSize, setBoardSize] = useState<BoardSize>(9);
  const [state, setState] = useState<GameState>(() =>
    createInitialState({ boardSize: 9, playerCount: 2, wallsPerPlayer: 10 })
  );
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [redoStack, setRedoStack] = useState<GameState[]>([]);
  const [tool, setTool] = useState<EditorTool>('wall_H');
  const [showPaths, setShowPaths] = useState(true);
  const [aiDiff, setAiDiff] = useState<AIDifficulty>('advanced');
  const [recommended, setRecommended] = useState<{ label: string; score: number; depth: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [showJsonPanel, setShowJsonPanel] = useState(false);

  const pushState = (next: GameState) => {
    setUndoStack((u) => [...u.slice(-25), state]);
    setRedoStack([]);
    setState(next);
    setRecommended(null);
    setNotice(null);
  };

  const resetBoard = (nextCount = playerCount, nextSize = boardSize) => {
    const fresh = createInitialState({
      boardSize: nextSize,
      playerCount: nextCount,
      wallsPerPlayer: nextCount === 4 ? 5 : 10,
    });
    setPlayerCount(nextCount);
    setBoardSize(nextSize);
    setUndoStack([]);
    setRedoStack([]);
    setState(fresh);
    setRecommended(null);
    setNotice(null);
    if (nextCount === 2 && (tool === 'move_p2' || tool === 'move_p3')) {
      setTool('move_p0');
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, state]);
    setState(prev);
    setRecommended(null);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, state]);
    setState(next);
    setRecommended(null);
  };

  const handleBoardAction = (action: MoveAction) => {
    if (action.type === 'wall') {
      // Toggle off if wall already exists, otherwise validate & place
      const existingIdx = state.walls.findIndex(
        (w) =>
          w.row === action.wall.row &&
          w.col === action.wall.col &&
          w.orientation === action.wall.orientation
      );
      if (existingIdx >= 0) {
        const nextWalls = state.walls.filter((_, i) => i !== existingIdx);
        pushState({ ...state, walls: nextWalls });
        return;
      }

      const check = validateWallPlacement(state, action.wall, state.currentPlayerIndex);
      if (!check.valid) {
        setNotice(check.reason ?? 'Invalid wall placement (blocks path or overlaps).');
        return;
      }
      pushState({
        ...state,
        walls: [...state.walls, { ...action.wall, placedBy: state.currentPlayerIndex }],
      });
      return;
    }

    // Pawn move in editor
    const seatIdx = tool.startsWith('move_p') ? Number(tool.slice(-1)) : state.currentPlayerIndex;
    if (seatIdx >= state.players.length) return;
    const occupied = state.players.some(
      (p, idx) => idx !== seatIdx && p.position.row === action.to.row && p.position.col === action.to.col
    );
    if (occupied) {
      setNotice('Another pawn occupies that square.');
      return;
    }
    const nextPlayers = state.players.map((p, idx) =>
      idx === seatIdx ? { ...p, position: { ...action.to } } : p
    );
    pushState({ ...state, players: nextPlayers });
  };

  const handleWallCountChange = (seat: number, count: number) => {
    const clamped = Math.max(0, Math.min(14, count));
    const nextPlayers = state.players.map((p, idx) =>
      idx === seat ? { ...p, wallsRemaining: clamped } : p
    );
    pushState({ ...state, players: nextPlayers });
  };

  const handleAnalyzePosition = () => {
    try {
      const res = computeAIMove(state, aiDiff, 'sandbox-eval', 450);
      const label =
        res.move.type === 'pawn'
          ? `Move pawn to ${String.fromCharCode(97 + res.move.to.col)}${state.boardSize - res.move.to.row}`
          : `Place ${res.move.wall.orientation === 'H' ? 'Horizontal' : 'Vertical'} wall at (${res.move.wall.row},${res.move.wall.col})`;
      setRecommended({ label, score: res.evaluation, depth: res.depthReached });
      setNotice(null);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to analyze position.');
    }
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        boardSize: state.boardSize,
        currentPlayerIndex: state.currentPlayerIndex,
        players: state.players.map((p) => ({
          id: p.id,
          position: p.position,
          wallsRemaining: p.wallsRemaining,
        })),
        walls: state.walls,
      },
      null,
      2
    );
    setImportText(payload);
    setShowJsonPanel(true);
    void copyToClipboard(payload).then((ok) => {
      setNotice(ok ? 'Position JSON copied to clipboard.' : 'Position JSON ready below to copy.');
    });
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importText);
      const sz: BoardSize = parsed.boardSize === 7 || parsed.boardSize === 11 ? parsed.boardSize : 9;
      const count: 2 | 4 = Array.isArray(parsed.players) && parsed.players.length === 4 ? 4 : 2;
      const base = createInitialState({ boardSize: sz, playerCount: count, wallsPerPlayer: count === 4 ? 5 : 10 });
      if (Array.isArray(parsed.players)) {
        base.players = base.players.map((p, idx) => {
          const inp = parsed.players[idx];
          if (!inp) return p;
          return {
            ...p,
            position: {
              row: Math.max(0, Math.min(sz - 1, Number(inp.position?.row ?? p.position.row))),
              col: Math.max(0, Math.min(sz - 1, Number(inp.position?.col ?? p.position.col))),
            },
            wallsRemaining: Math.max(0, Math.min(14, Number(inp.wallsRemaining ?? p.wallsRemaining))),
          };
        });
      }
      if (Array.isArray(parsed.walls)) {
        for (const w of parsed.walls) {
          const ori: WallOrientation = w.orientation === 'V' ? 'V' : 'H';
          const candidate = { row: Number(w.row), col: Number(w.col), orientation: ori };
          if (validateWallPlacement(base, candidate, 0).valid) {
            base.walls.push({ ...candidate, placedBy: 0 });
          }
        }
      }
      base.currentPlayerIndex = Math.max(0, Math.min(count - 1, Number(parsed.currentPlayerIndex ?? 0)));
      setPlayerCount(count);
      setBoardSize(sz);
      pushState(base);
      setNotice('Custom position imported and validated.');
    } catch {
      setNotice('Invalid JSON format. Please check the structure and try again.');
    }
  };

  const distances = useMemo(() => getAllShortestDistances(state), [state]);
  const liveEval = useMemo(() => evaluateState(state, 0), [state]);

  const inputMode = tool === 'wall_H' ? 'wall_H' : tool === 'wall_V' ? 'wall_V' : 'pawn';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]" data-testid="strategy-sandbox">
      {/* Left: Interactive Sandbox Board */}
      <div className="min-w-0 space-y-4">
        <div className="pc-panel flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#22D3EE]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#67E8F9]">
                Unranked Training
              </span>
              <h2 className="text-sm font-bold text-[var(--pc-text)]">Strategy Sandbox</h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
              Build custom 2P or 4P positions, inspect shortest paths, test PathBot ideas, or launch practice.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              title="Undo edit"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              title="Redo edit"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] disabled:opacity-40"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => resetBoard(playerCount, boardSize)}
              title="Reset board"
              className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-lg border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3.5 py-2 text-xs text-[var(--pc-text)]">
            {notice}
          </div>
        )}

        <GameBoard
          game={state}
          inputMode={inputMode}
          pendingWall={null}
          onMove={handleBoardAction}
          onSelectPendingWall={(w) => {
            if (w) handleBoardAction({ type: 'wall', wall: w });
          }}
          highlightShortestPath={showPaths}
        />
      </div>

      {/* Right: Sandbox Controls & Analysis */}
      <div className="min-w-0 space-y-4">
        <div className="pc-panel space-y-4 rounded-xl p-4">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1 text-[11px] font-bold uppercase text-[var(--pc-text-muted)]">Mode</div>
              <div className="grid grid-cols-2 gap-1">
                {([2, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => resetBoard(cnt, boardSize)}
                    className={`rounded-lg py-1.5 text-xs font-bold ${
                      playerCount === cnt
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                    }`}
                  >
                    {cnt}P
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1 text-[11px] font-bold uppercase text-[var(--pc-text-muted)]">Board</div>
              <div className="grid grid-cols-3 gap-1">
                {([7, 9, 11] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => resetBoard(playerCount, sz)}
                    className={`rounded-lg py-1.5 font-mono-num text-xs font-bold ${
                      boardSize === sz
                        ? 'bg-[#8B5CF6] text-white'
                        : 'bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                    }`}
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-bold uppercase text-[var(--pc-text-muted)]">
              Editor Tool
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setTool('wall_H')}
                className={`rounded-lg border py-1.5 text-xs font-bold ${
                  tool === 'wall_H'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                }`}
              >
                Toggle H-Wall
              </button>
              <button
                type="button"
                onClick={() => setTool('wall_V')}
                className={`rounded-lg border py-1.5 text-xs font-bold ${
                  tool === 'wall_V'
                    ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                }`}
              >
                Toggle V-Wall
              </button>
              {state.players.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setTool(`move_p${idx}` as EditorTool)}
                  className={`rounded-lg border py-1.5 text-xs font-bold ${
                    tool === `move_p${idx}`
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  Move P{idx + 1}
                </button>
              ))}
            </div>
          </div>

          {/* Wall Inventory Sliders & Distances */}
          <div className="space-y-2 border-t border-[var(--pc-border)] pt-3">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase text-[var(--pc-text-muted)]">
              <span>Walls &amp; Shortest Paths</span>
              <button
                type="button"
                onClick={() => setShowPaths((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#22D3EE]"
              >
                <Compass className="h-3.5 w-3.5" /> {showPaths ? 'Hide' : 'Show'}
              </button>
            </div>
            {state.players.map((p, idx) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--pc-text)]">
                  P{idx + 1}{' '}
                  <span className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                    ({distances[idx]} steps)
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleWallCountChange(idx, p.wallsRemaining - 1)}
                    className="h-6 w-6 rounded bg-[var(--pc-bg)] font-bold text-[var(--pc-text)]"
                  >
                    −
                  </button>
                  <span className="font-mono-num w-6 text-center font-bold text-[var(--pc-text)]">
                    {p.wallsRemaining}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleWallCountChange(idx, p.wallsRemaining + 1)}
                    className="h-6 w-6 rounded bg-[var(--pc-bg)] font-bold text-[var(--pc-text)]"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Live Eval & PathBot Recommendation */}
          <div className="space-y-2 border-t border-[var(--pc-border)] pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--pc-text-muted)]">Static Position Eval (P1)</span>
              <span className="font-mono-num font-bold text-[var(--pc-text)]">
                {liveEval >= 0 ? `+${liveEval.toFixed(1)}` : liveEval.toFixed(1)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={aiDiff}
                onChange={(e) => setAiDiff(e.target.value as AIDifficulty)}
                className="min-w-0 flex-1 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
              >
                <option value="casual">PathBot Casual</option>
                <option value="intermediate">PathBot Intermediate</option>
                <option value="advanced">PathBot Advanced</option>
                <option value="expert">PathBot Expert</option>
              </select>
              <button
                type="button"
                onClick={handleAnalyzePosition}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-3 py-1.5 text-xs font-bold text-[#C4B5FD] hover:bg-[#8B5CF6]/25"
              >
                <Sparkles className="h-3.5 w-3.5" /> Best Move
              </button>
            </div>

            {recommended && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
                <div className="font-bold">{recommended.label}</div>
                <div className="mt-0.5 font-mono-num text-[11px] opacity-85">
                  Depth {recommended.depth} · Eval {recommended.score >= 0 ? `+${recommended.score.toFixed(1)}` : recommended.score.toFixed(1)}
                </div>
              </div>
            )}
          </div>

          {/* Launch Practice vs PathBot */}
          <button
            type="button"
            data-testid="sandbox-launch-practice-btn"
            onClick={() => {
              startCustomState(state, aiDiff);
              onLaunchMatch();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#7C3AED]"
          >
            <Play className="h-4 w-4" /> Practice This Position vs PathBot
          </button>

          {/* Import / Export JSON */}
          <div className="flex items-center gap-2 border-t border-[var(--pc-border)] pt-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] py-1.5 text-xs font-semibold text-[var(--pc-text)]"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
            <button
              type="button"
              onClick={() => setShowJsonPanel((v) => !v)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] py-1.5 text-xs font-semibold text-[var(--pc-text)]"
            >
              <Upload className="h-3.5 w-3.5" /> Import JSON
            </button>
          </div>

          {showJsonPanel && (
            <div className="space-y-2">
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={5}
                placeholder='{"boardSize": 9, "players": [...], "walls": [...]}'
                className="w-full rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] p-2 font-mono-num text-[11px] text-[var(--pc-text)] outline-none focus:border-[#8B5CF6]"
              />
              <button
                type="button"
                onClick={handleImportJson}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#22D3EE] px-3 py-1.5 text-xs font-bold text-slate-950"
              >
                <Cpu className="h-3.5 w-3.5" /> Load Validated Position
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
