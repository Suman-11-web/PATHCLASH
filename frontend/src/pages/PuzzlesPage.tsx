import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Lightbulb,
  Puzzle as PuzzleIcon,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import { GameBoard } from '../components/GameBoard';
import { PuzzleRushPanel } from '../components/PuzzleRushPanel';
import { applyMove, createInitialState, validateMove } from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';
import {
  buildDailyClashShareText,
  getDailyClashNumber,
  getTodayUtcDateKey,
  loadDailyClashRecord,
  saveDailyClashRecord,
  type DailyClashRecord,
  type DailyMoveMark,
} from '../puzzles/dailyClash';
import {
  generateProceduralPuzzle,
  verifyProceduralAttempt,
  type ProceduralPuzzle,
  type ProceduralTheme,
} from '../puzzles/proceduralGenerator';
import { api, type PuzzleDTO, type PuzzleStatsDTO } from '../services/api';
import { copyToClipboard } from '../services/debug';
import {
  cachePuzzlesCatalog,
  loadCachedPuzzlesCatalog,
  loadOfflinePuzzleProgress,
  saveOfflinePuzzleSolved,
} from '../services/offlineDb';
import { useAuthStore } from '../stores/useAuthStore';
import { usePwaStore } from '../stores/usePwaStore';
import type { InputMode } from '../stores/useGameStore';

const DIFFICULTIES = ['all', 'beginner', 'casual', 'intermediate', 'advanced', 'expert'] as const;
const CATEGORIES = [
  { id: 'all', label: 'All Types' },
  { id: 'best_move', label: 'Best Move' },
  { id: 'wall_tactics', label: 'Wall Tactics' },
  { id: 'multi_move', label: 'Multi-Move' },
] as const;

const OFFLINE_FALLBACK_PUZZLES: PuzzleDTO[] = [
  {
    slug: 'offline-sprint-finish',
    title: 'Final Step Sprint (Offline)',
    description: 'Your pawn stands one square from the North goal edge. Step straight across to claim victory.',
    difficulty: 'beginner',
    category: 'best_move',
    rating: 1000,
    hint: 'Move your pawn directly north onto row 0.',
    explanation: 'Stepping onto the goal edge wins immediately before the opponent can block.',
    initial_state: (() => {
      const s = createInitialState({ boardSize: 9, wallsPerPlayer: 4 });
      s.players[0].position = { row: 1, col: 4 };
      s.players[1].position = { row: 6, col: 4 };
      return s;
    })(),
    total_steps: 1,
    is_daily: false,
    solved: false,
    attempts_count: 0,
    completed_at: null,
  },
];

export const PuzzlesPage: React.FC = () => {
  const { token, ensureSession } = useAuthStore();
  const isOnline = usePwaStore((s) => s.isOnline);
  const [offlineMode, setOfflineMode] = useState(false);
  const [puzzleTab, setPuzzleTab] = useState<'classic' | 'rush'>('classic');

  const [puzzles, setPuzzles] = useState<PuzzleDTO[]>([]);
  const [stats, setStats] = useState<PuzzleStatsDTO>({
    puzzle_rating: 1200,
    solved_count: 0,
    daily_streak: 0,
    best_streak: 0,
  });
  const [difficulty, setDifficulty] = useState<string>('all');
  const [category, setCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  const [activePuzzle, setActivePuzzle] = useState<PuzzleDTO | null>(null);
  const [boardState, setBoardState] = useState<GameState | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [inputMode, setInputMode] = useState<InputMode>('pawn');
  const [pendingWall, setPendingWall] = useState<{
    row: number;
    col: number;
    orientation: WallOrientation;
  } | null>(null);

  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [solvedNow, setSolvedNow] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorNonce, setErrorNonce] = useState(0);
  const [attemptMarks, setAttemptMarks] = useState<DailyMoveMark[]>([]);
  const solveStartRef = useRef<number>(Date.now());
  const [dailyRecord, setDailyRecord] = useState<DailyClashRecord | null>(() => loadDailyClashRecord());
  const [copiedShare, setCopiedShare] = useState(false);
  const clashNumber = getDailyClashNumber();

  const loadCatalog = async (diff = difficulty, cat = category) => {
    setLoading(true);
    try {
      const res = await api.listPuzzles({
        difficulty: diff === 'all' ? undefined : diff,
        category: cat === 'all' ? undefined : cat,
        token,
      });
      setOfflineMode(false);
      setPuzzles(res.puzzles);
      setStats(res.stats);
      if (diff === 'all' && cat === 'all' && res.puzzles.length > 0) {
        void cachePuzzlesCatalog(res.puzzles, res.daily_slug);
      }
      if (!activePuzzle && res.puzzles.length > 0) {
        const daily = res.puzzles.find((p) => p.slug === res.daily_slug) ?? res.puzzles[0];
        selectPuzzle(daily);
      }
    } catch {
      setOfflineMode(true);
      const cached = await loadCachedPuzzlesCatalog();
      const progress = await loadOfflinePuzzleProgress();
      const source = cached?.puzzles.length ? cached.puzzles : OFFLINE_FALLBACK_PUZZLES;
      const filtered = source
        .filter((p) => (diff === 'all' || p.difficulty === diff) && (cat === 'all' || p.category === cat))
        .map((p) => ({ ...p, solved: p.solved || progress.solvedSlugs.includes(p.slug) }));
      setPuzzles(filtered);
      setStats((s) => ({ ...s, solved_count: Math.max(s.solved_count, progress.solvedSlugs.length) }));
      if (!activePuzzle && filtered.length > 0) {
        selectPuzzle(filtered[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog(difficulty, category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, category, token]);

  const selectPuzzle = (p: PuzzleDTO) => {
    setActivePuzzle(p);
    setBoardState({ ...p.initial_state, moveHistory: [] });
    setStepIndex(0);
    setInputMode('pawn');
    setPendingWall(null);
    setShowHint(false);
    setSolvedNow(false);
    setFeedback(null);
    setAttemptMarks([]);
    solveStartRef.current = Date.now();
    setCopiedShare(false);
  };

  const launchProceduralDrill = (theme: ProceduralTheme) => {
    const generated = generateProceduralPuzzle(theme, Date.now() & 0xffff);
    selectPuzzle(generated);
  };

  const handlePuzzleMove = async (action: MoveAction) => {
    if (!activePuzzle || !boardState || solvedNow || submitting) return;
    setSubmitting(true);
    setPendingWall(null);
    try {
      if ('procedural' in activePuzzle && (activePuzzle as ProceduralPuzzle).procedural) {
        const res = verifyProceduralAttempt(activePuzzle as ProceduralPuzzle, boardState, action);
        if (!res.correct) {
          setErrorNonce((n) => n + 1);
          setFeedback({ type: 'error', text: res.message });
          return;
        }
        if (res.nextState) setBoardState(res.nextState);
        setSolvedNow(true);
        setFeedback({ type: 'success', text: res.message });
        return;
      }

      if (offlineMode || !isOnline) {
        const check = validateMove(boardState, action);
        if (!check.valid) {
          setErrorNonce((n) => n + 1);
          setFeedback({ type: 'error', text: check.reason || 'Illegal move.' });
          return;
        }
        const next = applyMove(boardState, action);
        setBoardState(next);
        const nextMarks: DailyMoveMark[] = [...attemptMarks, showHint ? 'hint' : 'optimal'];
        setAttemptMarks(nextMarks);
        if (next.status === 'finished' || stepIndex + 1 >= activePuzzle.total_steps) {
          setSolvedNow(true);
          if (activePuzzle.is_daily) {
            const rec: DailyClashRecord = {
              dateKey: getTodayUtcDateKey(),
              clashNumber,
              solved: true,
              marks: nextMarks,
              totalSteps: activePuzzle.total_steps,
              usedHint: showHint,
              solveSeconds: Math.max(1, Math.round((Date.now() - solveStartRef.current) / 1000)),
            };
            saveDailyClashRecord(rec);
            setDailyRecord(rec);
          }
          await saveOfflinePuzzleSolved(activePuzzle.slug);
          setPuzzles((prev) =>
            prev.map((item) => (item.slug === activePuzzle.slug ? { ...item, solved: true } : item))
          );
          setFeedback({
            type: 'success',
            text: activePuzzle.explanation || 'Solved offline using local PathClash engine!',
          });
        } else {
          setStepIndex((s) => s + 1);
          setFeedback({ type: 'info', text: 'Move validated offline. Continue to the next step.' });
        }
        return;
      }

      const activeToken = token ?? (await ensureSession());
      if (!activeToken) {
        setFeedback({ type: 'error', text: 'Unable to start a session to verify this puzzle.' });
        return;
      }
      const res = await api.attemptPuzzle(
        activePuzzle.slug,
        { action, step_index: stepIndex, used_hint: showHint },
        activeToken
      );
      setStats(res.stats);

      if (!res.correct) {
        setErrorNonce((n) => n + 1);
        setAttemptMarks((prev) => [...prev, 'miss']);
        setFeedback({
          type: 'error',
          text: res.message || 'Not the strongest continuation. Try again!',
        });
        return;
      }

      const nextMarks: DailyMoveMark[] = [...attemptMarks, showHint ? 'hint' : 'optimal'];
      setAttemptMarks(nextMarks);

      if (res.state) {
        setBoardState({ ...res.state, moveHistory: [] });
      }

      if (res.solved) {
        setSolvedNow(true);
        if (activePuzzle.is_daily) {
          const rec: DailyClashRecord = {
            dateKey: getTodayUtcDateKey(),
            clashNumber,
            solved: true,
            marks: nextMarks,
            totalSteps: activePuzzle.total_steps,
            usedHint: showHint,
            solveSeconds: Math.max(1, Math.round((Date.now() - solveStartRef.current) / 1000)),
          };
          saveDailyClashRecord(rec);
          setDailyRecord(rec);
        }
        setFeedback({
          type: 'success',
          text: res.explanation || activePuzzle.explanation,
        });
        setPuzzles((prev) =>
          prev.map((item) => (item.slug === activePuzzle.slug ? { ...item, solved: true } : item))
        );
      } else {
        setStepIndex(res.next_step_index ?? stepIndex + 1);
        setFeedback({
          type: 'info',
          text: 'Great move! Your opponent replied — find the next tactical step.',
        });
      }
    } catch (err) {
      setErrorNonce((n) => n + 1);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Illegal move.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const nextUnsolvedPuzzle = () => {
    if (!activePuzzle || puzzles.length === 0) return;
    const idx = puzzles.findIndex((p) => p.slug === activePuzzle.slug);
    const next = puzzles[(idx + 1) % puzzles.length];
    selectPuzzle(next);
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 pb-24 lg:py-7 lg:pb-8">
      {(offlineMode || !isOnline) && (
        <div
          data-testid="puzzles-offline-banner"
          className="mb-4 flex items-center gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
          Offline Mode — Playing cached tactical puzzles verified by the local engine.
        </div>
      )}
      {/* Header & Streak Stats */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <PuzzleIcon className="h-5 w-5 text-[#8B5CF6]" />
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--pc-text)]">
              Tactical Puzzles
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
            Engine-verified wall barricades, jump geometry, and multi-move combinations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2">
            <Flame className="h-4 w-4 text-amber-400" />
            <div>
              <div className="font-mono-num text-xs font-extrabold text-amber-200">
                {stats.daily_streak} Day Streak
              </div>
              <div className="text-[10px] text-amber-300/80">Best: {stats.best_streak}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3.5 py-2">
            <Trophy className="h-4 w-4 text-[#22D3EE]" />
            <div>
              <div className="font-mono-num text-xs font-extrabold text-[var(--pc-text)]">
                Rating {stats.puzzle_rating}
              </div>
              <div className="text-[10px] text-[var(--pc-text-muted)]">{stats.solved_count} solved</div>
            </div>
          </div>
        </div>
      </div>

      {/* Mode Switcher: Classic & Daily Clash vs Puzzle Rush & Survival */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="puzzles-tab-classic"
          onClick={() => setPuzzleTab('classic')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            puzzleTab === 'classic'
              ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white shadow-sm'
              : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
          }`}
        >
          <PuzzleIcon className="h-3.5 w-3.5" /> Classic &amp; Daily Clash
        </button>
        <button
          type="button"
          data-testid="puzzles-tab-rush"
          onClick={() => setPuzzleTab('rush')}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold transition ${
            puzzleTab === 'rush'
              ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
              : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
          }`}
        >
          <Zap className="h-3.5 w-3.5" /> Puzzle Rush &amp; Survival
        </button>
      </div>

      {puzzleTab === 'rush' ? (
        <PuzzleRushPanel />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left: Interactive Puzzle Board */}
        <div className="space-y-4">
          {activePuzzle && boardState ? (
            <>
              <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activePuzzle.is_daily && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
                          <Sparkles className="h-3 w-3" /> Daily Clash #{clashNumber}
                        </span>
                      )}
                      <span className="rounded-full bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#A78BFA]">
                        {activePuzzle.difficulty}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--pc-text-muted)]">
                        #{activePuzzle.rating}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-extrabold text-[var(--pc-text)]">
                      {activePuzzle.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                      {activePuzzle.description}
                    </p>
                  </div>
                  <div className="font-mono-num rounded-lg bg-[var(--pc-elevated)] px-2.5 py-1 text-[11px] font-bold text-[var(--pc-text)]">
                    Step {Math.min(stepIndex + 1, activePuzzle.total_steps)} / {activePuzzle.total_steps}
                  </div>
                </div>
              </div>

              <GameBoard
                game={boardState}
                inputMode={inputMode}
                pendingWall={pendingWall}
                onMove={handlePuzzleMove}
                onSelectPendingWall={setPendingWall}
                onSetInputMode={setInputMode}
                disabled={solvedNow || submitting}
                errorNonce={errorNonce}
              />

              {/* Dedicated Wall Placement & Hint Controls (Desktop + Mobile Touch) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-3">
                <div className="flex items-center gap-1.5">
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
                      className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                        inputMode === m.id
                          ? 'bg-[#8B5CF6] text-white'
                          : 'bg-[var(--pc-elevated)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  {pendingWall && (
                    <button
                      type="button"
                      onClick={() => handlePuzzleMove({ type: 'wall', wall: pendingWall })}
                      className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950"
                    >
                      Confirm Wall
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="puzzle-hint-btn"
                    onClick={() => setShowHint(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300"
                  >
                    <Lightbulb className="h-3.5 w-3.5" /> Hint
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPuzzle(activePuzzle)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-bold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset
                  </button>
                </div>
              </div>

              {showHint && !solvedNow && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  <strong className="font-bold">Hint:</strong> {activePuzzle.hint}
                </div>
              )}

              {feedback && (
                <div
                  data-testid="puzzle-feedback"
                  className={`rounded-2xl border p-4 text-xs leading-relaxed ${
                    feedback.type === 'success'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : feedback.type === 'error'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                        : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      {feedback.type === 'success' && (
                        <div className="mb-1 flex items-center gap-1.5 text-sm font-extrabold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" /> Puzzle Solved!
                        </div>
                      )}
                      <p>{feedback.text}</p>
                    </div>
                    {solvedNow && (
                      <button
                        type="button"
                        onClick={nextUnsolvedPuzzle}
                        className="shrink-0 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        Next Puzzle →
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Daily Clash Wordle-Style Spoiler-Free Share Card */}
              {activePuzzle.is_daily && (solvedNow || dailyRecord?.solved) && (() => {
                const marks = dailyRecord?.marks?.length ? dailyRecord.marks : attemptMarks;
                const solveSec = dailyRecord?.solveSeconds ?? Math.max(1, Math.round((Date.now() - solveStartRef.current) / 1000));
                const shareText = buildDailyClashShareText({
                  clashNumber,
                  streak: Math.max(1, stats.daily_streak),
                  marks,
                  totalSteps: activePuzzle.total_steps,
                  solveSeconds: solveSec,
                  usedHint: dailyRecord?.usedHint ?? showHint,
                  title: activePuzzle.title,
                });
                return (
                  <div
                    data-testid="daily-clash-share-card"
                    className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-600 dark:text-amber-300">
                          <Share2 className="h-3.5 w-3.5" /> Daily Clash #{clashNumber} — Spoiler-Free Share Card
                        </div>
                        <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--pc-text)]">
                          {shareText}
                        </pre>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          data-testid="daily-clash-copy-btn"
                          onClick={async () => {
                            const ok = await copyToClipboard(shareText);
                            if (ok) {
                              setCopiedShare(true);
                              window.setTimeout(() => setCopiedShare(false), 2000);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED]"
                        >
                          {copiedShare ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedShare ? 'Copied!' : 'Copy Share Card'}
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          ) : (
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-10 text-center text-sm text-[var(--pc-text-muted)]">
              {loading ? 'Loading tactical puzzles…' : 'No puzzles match the selected filters.'}
            </div>
          )}
        </div>

        {/* Right: Filters & Puzzle Catalog */}
        <div className="space-y-4">
          {/* Procedural Tactical Drill Generator (Engine-Validated) */}
          <div className="rounded-2xl border border-[#22D3EE]/30 bg-[var(--pc-surface)] p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#67E8F9]">
                Procedural Drill Generator
              </span>
              <span className="text-[10px] text-[var(--pc-text-muted)]">Engine-verified</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'immediate_win', label: 'Goal Sprint' },
                  { id: 'defensive_wall', label: 'Defensive Wall' },
                  { id: 'forced_jump', label: 'Forced Jump' },
                  { id: 'endgame_race', label: 'Diagonal Escape' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`proc-drill-${item.id}`}
                  onClick={() => launchProceduralDrill(item.id)}
                  className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--pc-text)] transition hover:border-[#22D3EE] hover:text-[#67E8F9]"
                >
                  + {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
              Difficulty
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DIFFICULTIES.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold capitalize transition ${
                    difficulty === d
                      ? 'bg-[#8B5CF6] text-white'
                      : 'bg-[var(--pc-elevated)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>

            <div className="mt-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
              Tactical Theme
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    category === c.id
                      ? 'bg-[#22D3EE]/20 text-[#22D3EE] ring-1 ring-[#22D3EE]/40'
                      : 'bg-[var(--pc-elevated)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
            <h3 className="mb-3 text-sm font-bold text-[var(--pc-text)]">
              Puzzle Library ({puzzles.length})
            </h3>
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {puzzles.map((p) => {
                const isSelected = activePuzzle?.slug === p.slug;
                return (
                  <button
                    key={p.slug}
                    type="button"
                    data-testid={`puzzle-item-${p.slug}`}
                    onClick={() => selectPuzzle(p)}
                    className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition ${
                      isSelected
                        ? 'border-[#8B5CF6]/60 bg-[#8B5CF6]/15'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/50 hover:border-[#8B5CF6]/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[var(--pc-text)]">
                          {p.title}
                        </span>
                        {p.is_daily && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300">
                            DAILY
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[10px] capitalize text-[var(--pc-text-muted)]">
                        <span>{p.difficulty}</span>
                        <span>·</span>
                        <span>{p.total_steps} move{p.total_steps > 1 ? 's' : ''}</span>
                        <span>·</span>
                        <span className="font-mono-num">{p.rating}</span>
                      </div>
                    </div>
                    {p.solved ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--pc-elevated)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
