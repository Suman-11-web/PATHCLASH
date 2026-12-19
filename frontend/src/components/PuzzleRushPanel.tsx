import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Clock,
  Copy,
  Flame,
  Heart,
  Play,
  RotateCcw,
  Share2,
  Trophy,
  Zap,
} from 'lucide-react';
import { applyMove, validateMove } from '../game-engine';
import type { GameState, MoveAction, WallOrientation } from '../game-engine/types';
import {
  generateProceduralPuzzle,
  verifyProceduralAttempt,
  type ProceduralPuzzle,
  type ProceduralTheme,
} from '../puzzles/proceduralGenerator';
import { copyToClipboard } from '../services/debug';
import { soundManager } from '../services/sound';
import type { InputMode } from '../stores/useGameStore';
import { GameBoard } from './GameBoard';

type RushMode = 'blitz_3m' | 'survival';

interface RushBestScores {
  blitz_3m: number;
  survival: number;
}

const STORAGE_KEY = 'pathclash-puzzle-rush-best-v1';
const THEMES: ProceduralTheme[] = ['immediate_win', 'defensive_wall', 'forced_jump', 'endgame_race'];

function loadBestScores(): RushBestScores {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { blitz_3m: 0, survival: 0 };
    const parsed = JSON.parse(raw) as Partial<RushBestScores>;
    return {
      blitz_3m: typeof parsed.blitz_3m === 'number' ? parsed.blitz_3m : 0,
      survival: typeof parsed.survival === 'number' ? parsed.survival : 0,
    };
  } catch {
    return { blitz_3m: 0, survival: 0 };
  }
}

function saveBestScore(mode: RushMode, score: number): RushBestScores {
  const current = loadBestScores();
  if (score > current[mode]) {
    current[mode] = score;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // ignore storage quota
    }
  }
  return current;
}

function difficultyForScore(score: number): 'beginner' | 'casual' | 'intermediate' | 'advanced' | 'expert' {
  if (score < 3) return 'beginner';
  if (score < 7) return 'casual';
  if (score < 12) return 'intermediate';
  if (score < 18) return 'advanced';
  return 'expert';
}

export const PuzzleRushPanel: React.FC = () => {
  const [mode, setMode] = useState<RushMode>('blitz_3m');
  const [phase, setPhase] = useState<'idle' | 'playing' | 'finished'>('idle');
  const [bestScores, setBestScores] = useState<RushBestScores>(() => loadBestScores());

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [strikes, setStrikes] = useState(0);
  const [timeLeftSec, setTimeLeftSec] = useState(180);
  const [marks, setMarks] = useState<Array<'hit' | 'miss'>>([]);
  const [popBanner, setPopBanner] = useState<{ id: number; text: string; ok: boolean } | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const [puzzle, setPuzzle] = useState<ProceduralPuzzle | null>(null);
  const [boardState, setBoardState] = useState<GameState | null>(null);
  const [inputMode, setInputMode] = useState<InputMode>('pawn');
  const [pendingWall, setPendingWall] = useState<{
    row: number;
    col: number;
    orientation: WallOrientation;
  } | null>(null);
  const [errorNonce, setErrorNonce] = useState(0);
  const seedRef = useRef<number>(Date.now());

  const spawnNextPuzzle = (nextScore: number) => {
    seedRef.current += 97 + nextScore * 13;
    const theme = THEMES[nextScore % THEMES.length];
    const p = generateProceduralPuzzle(theme, seedRef.current);
    setPuzzle({ ...p, difficulty: difficultyForScore(nextScore) });
    setBoardState({ ...p.initial_state, moveHistory: [] });
    setInputMode('pawn');
    setPendingWall(null);
  };

  const startRush = (chosenMode: RushMode) => {
    setMode(chosenMode);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setStrikes(0);
    setTimeLeftSec(180);
    setMarks([]);
    setPopBanner(null);
    setCopiedShare(false);
    setPhase('playing');
    spawnNextPuzzle(0);
  };

  // Countdown timer for 3:00 Timed Rush
  useEffect(() => {
    if (phase !== 'playing' || mode !== 'blitz_3m') return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          setPhase('finished');
          soundManager.play('win');
          return 0;
        }
        if (prev <= 11) {
          soundManager.play('tick');
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, mode]);

  // Save best score when run finishes
  useEffect(() => {
    if (phase === 'finished') {
      setBestScores(saveBestScore(mode, score));
    }
  }, [phase, mode, score]);

  const handleMove = (action: MoveAction) => {
    if (phase !== 'playing' || !puzzle || !boardState) return;
    const check = validateMove(boardState, action);
    if (!check.valid) {
      setErrorNonce((n) => n + 1);
      soundManager.play('invalid');
      return;
    }

    const res = verifyProceduralAttempt(puzzle, boardState, action);
    setPendingWall(null);

    if (res.correct) {
      const nextScore = score + 1;
      const nextStreak = streak + 1;
      setScore(nextScore);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setMarks((m) => [...m, 'hit']);
      setBoardState(applyMove(boardState, action));
      soundManager.play(nextStreak >= 5 ? 'win' : 'pawn');
      setPopBanner({
        id: Date.now(),
        text: nextStreak >= 3 ? `🔥 +1 (${nextStreak}x Streak!)` : '✓ +1 Solved!',
        ok: true,
      });
      window.setTimeout(() => {
        spawnNextPuzzle(nextScore);
      }, 280);
    } else {
      const nextStrikes = strikes + 1;
      setStrikes(nextStrikes);
      setStreak(0);
      setMarks((m) => [...m, 'miss']);
      setErrorNonce((n) => n + 1);
      soundManager.play('invalid');
      setPopBanner({
        id: Date.now(),
        text: `✕ Strike ${nextStrikes}/3`,
        ok: false,
      });
      if (nextStrikes >= 3) {
        setPhase('finished');
      } else {
        window.setTimeout(() => {
          spawnNextPuzzle(score);
        }, 420);
      }
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const shareText = [
    `⚡ PathClash Puzzle Rush (${mode === 'blitz_3m' ? '3:00 Blitz' : 'Survival'})`,
    `Score: ${score} solved · 🔥 Best Streak: ${bestStreak}`,
    marks.slice(0, 20).map((m) => (m === 'hit' ? '🟩' : '🟥')).join('') || '⬜',
    'https://pathclashgame.vercel.app/puzzles',
  ].join('\n');

  if (phase === 'idle') {
    return (
      <div
        data-testid="puzzle-rush-lobby"
        className="mx-auto max-w-3xl rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-300">
              <Zap className="h-3.5 w-3.5" /> Arcade Mode
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-[var(--pc-text)]">
              PathClash Puzzle Rush
            </h2>
            <p className="mt-1 text-sm text-[var(--pc-text-muted)]">
              Solve infinite escalating tactical puzzles back-to-back. 3 strikes and you&apos;re out!
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">3m Best</div>
              <div className="font-mono-num text-lg font-extrabold text-[#8B5CF6]">{bestScores.blitz_3m}</div>
            </div>
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Survival</div>
              <div className="font-mono-num text-lg font-extrabold text-[#22D3EE]">{bestScores.survival}</div>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            data-testid="start-rush-blitz-btn"
            onClick={() => startRush('blitz_3m')}
            className="group flex flex-col justify-between rounded-2xl border border-[#8B5CF6]/40 bg-gradient-to-br from-[#8B5CF6]/15 to-transparent p-5 text-left transition hover:border-[#8B5CF6] hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B5CF6]/20 text-[#8B5CF6]">
                  <Clock className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-[#8B5CF6]/20 px-2.5 py-0.5 font-mono-num text-xs font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                  3:00 · 3 Strikes
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-[var(--pc-text)]">3-Minute Blitz Rush</h3>
              <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
                Race the clock through rapidly escalating jump, path-race, and wall-block tactics.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#8B5CF6] group-hover:translate-x-0.5 transition">
              <Play className="h-3.5 w-3.5" /> Start 3-Minute Rush
            </div>
          </button>

          <button
            type="button"
            data-testid="start-rush-survival-btn"
            onClick={() => startRush('survival')}
            className="group flex flex-col justify-between rounded-2xl border border-[#22D3EE]/40 bg-gradient-to-br from-[#22D3EE]/15 to-transparent p-5 text-left transition hover:border-[#22D3EE] hover:shadow-md"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#22D3EE]/20 text-[#0E7490] dark:text-[#22D3EE]">
                  <Flame className="h-5 w-5" />
                </span>
                <span className="rounded-full bg-[#22D3EE]/20 px-2.5 py-0.5 font-mono-num text-xs font-bold text-[#0E7490] dark:text-[#67E8F9]">
                  No Clock · 3 Strikes
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-[var(--pc-text)]">Survival Mode</h3>
              <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
                Take your time and calculate deeply. Difficulty climbs from Beginner to Expert.
              </p>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0E7490] dark:text-[#22D3EE] group-hover:translate-x-0.5 transition">
              <Play className="h-3.5 w-3.5" /> Start Survival
            </div>
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'finished') {
    return (
      <div
        data-testid="puzzle-rush-summary"
        className="mx-auto max-w-xl rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6 text-center shadow-lg"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-500">
          <Trophy className="h-7 w-7" />
        </div>
        <h2 className="mt-3 text-2xl font-extrabold text-[var(--pc-text)]">
          Puzzle Rush Complete!
        </h2>
        <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
          {mode === 'blitz_3m' ? '3-Minute Timed Blitz' : 'Survival (3 Strikes)'}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Solved</div>
            <div className="mt-0.5 font-mono-num text-2xl font-extrabold text-[#8B5CF6]">{score}</div>
          </div>
          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Best Streak</div>
            <div className="mt-0.5 font-mono-num text-2xl font-extrabold text-amber-500">{bestStreak}</div>
          </div>
          <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Personal Best</div>
            <div className="mt-0.5 font-mono-num text-2xl font-extrabold text-emerald-500">
              {bestScores[mode]}
            </div>
          </div>
        </div>

        <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-3 text-left font-mono text-xs text-[var(--pc-text)]">
          {shareText}
        </pre>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => startRush(mode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#7C3AED]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Play Again
          </button>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyToClipboard(shareText);
              if (ok) {
                setCopiedShare(true);
                window.setTimeout(() => setCopiedShare(false), 2000);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-4 py-2.5 text-xs font-bold text-[var(--pc-text)]"
          >
            {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedShare ? 'Copied!' : 'Copy Share Card'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300"
          >
            <Share2 className="h-3.5 w-3.5" /> WhatsApp
          </a>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="puzzle-rush-active" className="mx-auto max-w-4xl space-y-4">
      {/* Live Arcade HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-[#8B5CF6]/15 px-3 py-1.5 text-center">
            <div className="text-[9px] font-bold uppercase text-[var(--pc-text-muted)]">Score</div>
            <div className="font-mono-num text-lg font-extrabold text-[#8B5CF6]">{score}</div>
          </div>
          {streak >= 2 && (
            <div className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-600 dark:text-amber-300">
              <Flame className="h-3.5 w-3.5" /> {streak}x Streak
            </div>
          )}
          <div className="flex items-center gap-1" aria-label="Lives remaining">
            {[0, 1, 2].map((idx) => (
              <Heart
                key={idx}
                className={`h-4 w-4 transition ${
                  idx < 3 - strikes ? 'fill-rose-500 text-rose-500' : 'text-[var(--pc-text-muted)]/30'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {mode === 'blitz_3m' && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono-num text-sm font-extrabold ${
                timeLeftSec <= 15
                  ? 'animate-pulse border-rose-500/60 bg-rose-500/15 text-rose-500'
                  : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text)]'
              }`}
            >
              <Clock className="h-4 w-4" /> {formatTimer(timeLeftSec)}
            </div>
          )}
          <button
            type="button"
            onClick={() => setPhase('finished')}
            className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
          >
            End Run
          </button>
        </div>
      </div>

      {puzzle && boardState && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
          <div className="relative flex flex-col items-center">
            <AnimatePresence>
              {popBanner && (
                <motion.div
                  key={popBanner.id}
                  initial={{ opacity: 0, y: 12, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12 }}
                  className={`pointer-events-none absolute top-3 z-20 rounded-full px-3.5 py-1 text-xs font-extrabold shadow-lg ${
                    popBanner.ok
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {popBanner.text}
                </motion.div>
              )}
            </AnimatePresence>

            <GameBoard
              game={boardState}
              inputMode={inputMode}
              pendingWall={pendingWall}
              onMove={handleMove}
              onSelectPendingWall={setPendingWall}
              onSetInputMode={setInputMode}
              errorNonce={errorNonce}
              className="max-w-[min(560px,calc(100vh-220px))]"
            />
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-[#22D3EE]/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#0E7490] dark:text-[#67E8F9]">
                {puzzle.difficulty}
              </span>
              <span className="font-mono-num text-[11px] font-bold text-[var(--pc-text-muted)]">
                #{score + 1}
              </span>
            </div>
            <h3 className="text-sm font-extrabold text-[var(--pc-text)]">{puzzle.title}</h3>
            <p className="text-xs leading-relaxed text-[var(--pc-text-muted)]">{puzzle.description}</p>

            {/* Quick Wall / Pawn switcher */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {(
                [
                  { id: 'pawn', label: 'Move' },
                  { id: 'wall_H', label: 'H-Wall' },
                  { id: 'wall_V', label: 'V-Wall' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInputMode(t.id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                    inputMode === t.id
                      ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {marks.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-2">
                {marks.slice(-15).map((m, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-sm ${m === 'hit' ? 'bg-emerald-500' : 'bg-rose-500'}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
