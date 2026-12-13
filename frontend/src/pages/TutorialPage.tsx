import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import { applyMove, validateMove } from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';
import { GameBoard } from '../components/GameBoard';
import type { InputMode } from '../stores/useGameStore';

interface TutorialStep {
  id: string;
  title: string;
  objective: string;
  hint: string;
  initialState: GameState;
  defaultInputMode: InputMode;
  checkSuccess: (next: GameState, action: MoveAction) => boolean;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'move',
    title: '1. Race to the Opposite Edge',
    objective: 'Move your Violet pawn one square forward toward the glowing top edge.',
    hint: 'Click or tap the highlighted square directly above your pawn.',
    defaultInputMode: 'pawn',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 6, col: 3 }, goalEdge: 'TOP', wallsRemaining: 5, color: '#8B5CF6' },
        { id: 1, name: 'Guide', position: { row: 0, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 5, color: '#22D3EE' },
      ],
      walls: [],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (_next, action) => action.type === 'pawn' && action.to.row === 5 && action.to.col === 3,
  },
  {
    id: 'jump',
    title: '2. Straight Opponent Jump',
    objective: 'When face-to-face with an opponent, leap right over them in a single turn!',
    hint: 'Click the highlighted square directly behind the Cyan pawn.',
    defaultInputMode: 'pawn',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 4, col: 3 }, goalEdge: 'TOP', wallsRemaining: 5, color: '#8B5CF6' },
        { id: 1, name: 'Guide', position: { row: 3, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 5, color: '#22D3EE' },
      ],
      walls: [],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (_next, action) => action.type === 'pawn' && action.to.row === 2 && action.to.col === 3,
  },
  {
    id: 'diagonal',
    title: '3. Diagonal Side-Step',
    objective: 'A wall blocks your straight jump! Slide diagonally to either side of your opponent.',
    hint: 'Click either highlighted square to the left or right of the Cyan pawn.',
    defaultInputMode: 'pawn',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 4, col: 3 }, goalEdge: 'TOP', wallsRemaining: 5, color: '#8B5CF6' },
        { id: 1, name: 'Guide', position: { row: 3, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 4, color: '#22D3EE' },
      ],
      walls: [{ row: 2, col: 3, orientation: 'H' }],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (_next, action) =>
      action.type === 'pawn' && action.to.row === 3 && (action.to.col === 2 || action.to.col === 4),
  },
  {
    id: 'wall',
    title: '4. Place a Tactical Wall (No Trapping!)',
    objective: 'Place a horizontal wall in front of the Cyan pawn to force a detour — while leaving a legal path open.',
    hint: 'Hover or tap the horizontal groove directly below the Cyan pawn to place a wall.',
    defaultInputMode: 'wall_H',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 5, col: 3 }, goalEdge: 'TOP', wallsRemaining: 5, color: '#8B5CF6' },
        { id: 1, name: 'Guide', position: { row: 1, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 5, color: '#22D3EE' },
      ],
      walls: [],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (_next, action) => action.type === 'wall',
  },
];

interface TutorialPageProps {
  onBack: () => void;
  onStartComputerMatch: () => void;
}

export const TutorialPage: React.FC<TutorialPageProps> = ({ onBack, onStartComputerMatch }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const step = TUTORIAL_STEPS[stepIdx];
  const [game, setGame] = useState<GameState>(step.initialState);
  const [inputMode, setInputMode] = useState<InputMode>(step.defaultInputMode);
  const [pendingWall, setPendingWall] = useState<{
    row: number;
    col: number;
    orientation: WallOrientation;
  } | null>(null);
  const [completed, setCompleted] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadStep = (idx: number) => {
    const s = TUTORIAL_STEPS[idx];
    setStepIdx(idx);
    setGame(s.initialState);
    setInputMode(s.defaultInputMode);
    setPendingWall(null);
    setCompleted(false);
    setFeedback(null);
  };

  const handleMove = (action: MoveAction) => {
    if (completed) return;
    const check = validateMove(game, action);
    if (!check.valid) {
      setFeedback(check.reason ?? 'Illegal move.');
      return;
    }
    const next = applyMove(game, action);
    setGame(next);
    setPendingWall(null);
    if (step.checkSuccess(next, action)) {
      setCompleted(true);
      setFeedback(null);
    } else {
      setFeedback('Legal move, but try the highlighted lesson goal! Click Reset to retry.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-clip px-4 py-6 pb-floating-nav lg:pb-10">
      <div className="mb-5 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-sm font-medium text-[var(--pc-text)] hover:border-[var(--pc-border-strong)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Lobby
        </button>
        <span className="font-mono-num text-xs font-semibold text-[var(--pc-text-muted)]">
          Lesson {stepIdx + 1} of {TUTORIAL_STEPS.length}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="flex min-w-0 flex-col items-center gap-3">
          <GameBoard
            game={game}
            inputMode={inputMode}
            pendingWall={pendingWall}
            onMove={handleMove}
            onSelectPendingWall={setPendingWall}
            onSetInputMode={setInputMode}
            highlightShortestPath
          />
          {pendingWall && !completed && (
            <button
              type="button"
              onClick={() => handleMove({ type: 'wall', wall: pendingWall })}
              className="rounded-xl bg-[#8B5CF6] px-5 py-2 text-sm font-bold text-white hover:bg-[#7C3AED]"
            >
              Confirm Wall Placement
            </button>
          )}
        </div>

        <div className="space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <h2 className="text-lg font-bold text-[var(--pc-text)]">{step.title}</h2>
          <p className="text-sm leading-relaxed text-[var(--pc-text-muted)]">{step.objective}</p>

          <div className="rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-3 text-xs text-[var(--pc-text)]">
            <strong className="text-[#A78BFA]">Tip:</strong> {step.hint}
          </div>

          {feedback && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              {feedback}
            </div>
          )}

          {completed && (
            <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 p-3.5 text-sm font-semibold text-[#22C55E]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Lesson complete!
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => loadStep(stepIdx)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>

            {stepIdx < TUTORIAL_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => loadStep(stepIdx + 1)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
              >
                Next Lesson <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartComputerMatch}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-[#16A34A]"
              >
                <Sparkles className="h-3.5 w-3.5" /> Play vs Computer
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
