import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { applyMove, getAllShortestDistances, validateMove } from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';
import { GameBoard } from '../components/GameBoard';
import type { InputMode } from '../stores/useGameStore';

interface TutorialStep {
  id: string;
  track: 'core' | 'academy';
  title: string;
  badge: string;
  objective: string;
  hint: string;
  initialState: GameState;
  defaultInputMode: InputMode;
  checkSuccess: (next: GameState, action: MoveAction, prev: GameState) => boolean;
}

const COMPLETED_STORAGE_KEY = 'pathclash-academy-completed-v1';

function loadCompletedLessons(): string[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveCompletedLessons(ids: string[]): void {
  try {
    window.localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'move',
    track: 'core',
    badge: 'Basics 1',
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
    track: 'core',
    badge: 'Basics 2',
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
    track: 'core',
    badge: 'Basics 3',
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
    track: 'core',
    badge: 'Basics 4',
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
  // =========================================================================
  // INTERACTIVE TACTICAL ACADEMY — 5 GUIDED MICRO-LESSONS
  // =========================================================================
  {
    id: 'academy-sidestep',
    track: 'academy',
    badge: 'Academy 1',
    title: 'Jump & Diagonal Sidestep Escape',
    objective: 'Your rival blocked your straight lane and backed you against a side wall. Use the diagonal sidestep to bypass them toward the open flank!',
    hint: 'Look for the glowing diagonal square to the left of the Cyan pawn (row 3, col 4).',
    defaultInputMode: 'pawn',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 4, col: 5 }, goalEdge: 'TOP', wallsRemaining: 3, color: '#8B5CF6' },
        { id: 1, name: 'Rival', position: { row: 3, col: 5 }, goalEdge: 'BOTTOM', wallsRemaining: 3, color: '#22D3EE' },
      ],
      walls: [
        { row: 2, col: 4, orientation: 'H' },
        { row: 3, col: 5, orientation: 'V' },
      ],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (_next, action) => action.type === 'pawn' && action.to.row === 3 && action.to.col === 4,
  },
  {
    id: 'academy-funnel',
    track: 'academy',
    badge: 'Academy 2',
    title: 'The 2-Wall Funnel',
    objective: 'Extend an existing barricade to add at least +2 steps to your opponent’s shortest path without slowing yourself down.',
    hint: 'Switch to H-Wall and place a horizontal barricade directly below Cyan to seal off the center corridor.',
    defaultInputMode: 'wall_H',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 4, col: 3 }, goalEdge: 'TOP', wallsRemaining: 4, color: '#8B5CF6' },
        { id: 1, name: 'Rival', position: { row: 2, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 4, color: '#22D3EE' },
      ],
      walls: [{ row: 2, col: 1, orientation: 'H' }],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (next, action, prev) => {
      if (action.type !== 'wall') return false;
      const beforeOpp = getAllShortestDistances(prev)[1] ?? 0;
      const afterOpp = getAllShortestDistances(next)[1] ?? 0;
      return afterOpp - beforeOpp >= 2;
    },
  },
  {
    id: 'academy-tempo',
    track: 'academy',
    badge: 'Academy 3',
    title: 'Wall Economy & Tempo',
    objective: 'You have 1 wall left and are tied in the race. Place a wall that increases your opponent’s distance by more than it costs you!',
    hint: 'Block Cyan’s direct lane near row 4 (H-Wall) so they must loop around while you keep sprinting north.',
    defaultInputMode: 'wall_H',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 2, col: 1 }, goalEdge: 'TOP', wallsRemaining: 1, color: '#8B5CF6' },
        { id: 1, name: 'Rival', position: { row: 4, col: 5 }, goalEdge: 'BOTTOM', wallsRemaining: 0, color: '#22D3EE' },
      ],
      walls: [{ row: 4, col: 3, orientation: 'V' }],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (next, action, prev) => {
      if (action.type !== 'wall') return false;
      const prevD = getAllShortestDistances(prev);
      const nextD = getAllShortestDistances(next);
      const oppGain = (nextD[1] ?? 0) - (prevD[1] ?? 0);
      const myCost = (nextD[0] ?? 0) - (prevD[0] ?? 0);
      return oppGain >= 2 && myCost <= 0;
    },
  },
  {
    id: 'academy-parity',
    track: 'academy',
    badge: 'Academy 4',
    title: 'Endgame Parity Race',
    objective: 'Both players are out of walls! Don’t waste a sideways step — sprint directly onto your goal row to clinch the win.',
    hint: 'Step straight north onto row 0 to finish the match immediately.',
    defaultInputMode: 'pawn',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 1, col: 3 }, goalEdge: 'TOP', wallsRemaining: 0, color: '#8B5CF6' },
        { id: 1, name: 'Rival', position: { row: 5, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 0, color: '#22D3EE' },
      ],
      walls: [
        { row: 1, col: 2, orientation: 'V' },
        { row: 1, col: 3, orientation: 'V' },
      ],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (next, action) => action.type === 'pawn' && next.winnerId === 0,
  },
  {
    id: 'academy-4p',
    track: 'academy',
    badge: 'Academy 5',
    title: '4-Player Crossroads',
    objective: 'In 4-Player Arena, one well-placed wall slows multiple rivals at once! Place a wall that delays at least one rival without blocking your own sprint.',
    hint: 'Place a horizontal or vertical wall near the center crossroads to disrupt North or West.',
    defaultInputMode: 'wall_H',
    initialState: {
      boardSize: 7,
      players: [
        { id: 0, name: 'You', position: { row: 5, col: 3 }, goalEdge: 'TOP', wallsRemaining: 3, color: '#8B5CF6' },
        { id: 1, name: 'North', position: { row: 1, col: 3 }, goalEdge: 'BOTTOM', wallsRemaining: 3, color: '#22D3EE' },
        { id: 2, name: 'West', position: { row: 3, col: 1 }, goalEdge: 'RIGHT', wallsRemaining: 3, color: '#F59E0B' },
        { id: 3, name: 'East', position: { row: 3, col: 5 }, goalEdge: 'LEFT', wallsRemaining: 3, color: '#EC4899' },
      ],
      walls: [],
      currentPlayerIndex: 0,
      status: 'playing',
      winnerId: null,
      winReason: null,
      moveHistory: [],
      ply: 0,
    },
    checkSuccess: (next, action, prev) => {
      if (action.type !== 'wall') return false;
      const prevD = getAllShortestDistances(prev);
      const nextD = getAllShortestDistances(next);
      const slowedRivals = [1, 2, 3].filter((seat) => (nextD[seat] ?? 0) > (prevD[seat] ?? 0));
      return slowedRivals.length >= 1 && (nextD[0] ?? 0) <= (prevD[0] ?? 0);
    },
  },
];

interface TutorialPageProps {
  onBack: () => void;
  onStartComputerMatch: () => void;
}

export const TutorialPage: React.FC<TutorialPageProps> = ({ onBack, onStartComputerMatch }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>(() => loadCompletedLessons());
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
    if (step.checkSuccess(next, action, game)) {
      setCompleted(true);
      setFeedback(null);
      if (!completedIds.includes(step.id)) {
        const updated = [...completedIds, step.id];
        setCompletedIds(updated);
        saveCompletedLessons(updated);
      }
    } else {
      setFeedback('Legal move, but try the highlighted tactical goal! Click Reset to retry.');
    }
  };

  const coreSteps = TUTORIAL_STEPS.map((s, idx) => ({ s, idx })).filter((x) => x.s.track === 'core');
  const academySteps = TUTORIAL_STEPS.map((s, idx) => ({ s, idx })).filter((x) => x.s.track === 'academy');
  const pct = Math.round((completedIds.length / TUTORIAL_STEPS.length) * 100);

  return (
    <div className="mx-auto w-full max-w-6xl overflow-x-clip px-4 py-6 pb-floating-nav lg:pb-10">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-sm font-medium text-[var(--pc-text)] hover:border-[var(--pc-border-strong)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Lobby
          </button>
          <div>
            <div className="flex items-center gap-1.5">
              <GraduationCap className="h-4 w-4 text-[#8B5CF6]" />
              <h1 className="text-base font-extrabold text-[var(--pc-text)]">
                PathClash Tactical Academy
              </h1>
            </div>
            <p className="text-[11px] text-[var(--pc-text-muted)]">
              Core Rules + 5 Interactive Grandmaster Micro-Lessons
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3.5 py-2">
          <Award className="h-4 w-4 text-amber-400" />
          <div>
            <div className="font-mono-num text-xs font-extrabold text-[var(--pc-text)]">
              {completedIds.length} / {TUTORIAL_STEPS.length} Mastered ({pct}%)
            </div>
            <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-[var(--pc-elevated)]">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>
      </div>

      {/* Lesson Curriculum Selector */}
      <div className="mb-5 grid gap-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-3.5 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <BookOpen className="h-3.5 w-3.5 text-[#8B5CF6]" /> Core Rules (4)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {coreSteps.map(({ s, idx }) => {
              const done = completedIds.includes(s.id);
              const active = stepIdx === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`lesson-pill-${s.id}`}
                  onClick={() => loadStep(idx)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                      : done
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {done && <CheckCircle2 className="h-3 w-3" />}
                  {s.badge}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <GraduationCap className="h-3.5 w-3.5 text-[#22D3EE]" /> Tactical Academy (5)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {academySteps.map(({ s, idx }) => {
              const done = completedIds.includes(s.id);
              const active = stepIdx === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`lesson-pill-${s.id}`}
                  onClick={() => loadStep(idx)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'border-[#22D3EE] bg-[#22D3EE] text-slate-950'
                      : done
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {done && <CheckCircle2 className="h-3 w-3" />}
                  {s.badge}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start">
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

          {/* Mode Toggle for Wall / Pawn Drills */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {(
              [
                { id: 'pawn', label: 'Move Pawn' },
                { id: 'wall_H', label: 'H-Wall' },
                { id: 'wall_V', label: 'V-Wall' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setInputMode(m.id);
                  setPendingWall(null);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  inputMode === m.id
                    ? 'bg-[#8B5CF6] text-white'
                    : 'border border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)]'
                }`}
              >
                {m.label}
              </button>
            ))}
            {pendingWall && !completed && (
              <button
                type="button"
                onClick={() => handleMove({ type: 'wall', wall: pendingWall })}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Confirm Wall
              </button>
            )}
          </div>
        </div>

        <div className="space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="flex items-center justify-between">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                step.track === 'academy'
                  ? 'bg-[#22D3EE]/15 text-[#0E7490] dark:text-[#67E8F9]'
                  : 'bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#C4B5FD]'
              }`}
            >
              {step.badge}
            </span>
            {completedIds.includes(step.id) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-500">
                <CheckCircle2 className="h-3.5 w-3.5" /> Mastered
              </span>
            )}
          </div>

          <h2 className="text-lg font-bold text-[var(--pc-text)]">{step.title}</h2>
          <p className="text-sm leading-relaxed text-[var(--pc-text-muted)]">{step.objective}</p>

          <div className="rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 p-3 text-xs text-[var(--pc-text)]">
            <strong className="text-[#A78BFA]">Coach Tip:</strong> {step.hint}
          </div>

          {feedback && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-200">
              {feedback}
            </div>
          )}

          {completed && (
            <div className="rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 p-3.5 text-sm font-semibold text-emerald-600 dark:text-[#22C55E]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                Drill mastered! Badge saved.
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
                <Sparkles className="h-3.5 w-3.5" /> Play vs PathBot
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
