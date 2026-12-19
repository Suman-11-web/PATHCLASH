import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Pause,
  Play,
  RotateCw,
  Route,
  Sparkles,
  Swords,
  Trophy,
  Unlock,
  Video,
} from 'lucide-react';
import { analyzeMatchReplay, type MatchAnalysisReport, type MoveQuality } from '../ai/analysis';
import { GameBoard } from '../components/GameBoard';
import { applyMove, getAllShortestDistances } from '../game-engine';
import { detectOpening } from '../game-engine/openings';
import type { GameState } from '../game-engine/types';
import { api, type ReplayBundleDTO } from '../services/api';
import { copyToClipboard } from '../services/debug';
import { useAuthStore } from '../stores/useAuthStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { exportMatchPosterPng, exportReplayVideoWebm } from '../utils/matchExport';

interface ReplayStudioPageProps {
  matchId: string | null;
  localReplay?: ReplayBundleDTO | null;
  autoAnalyze?: boolean;
  onBack: () => void;
  onOpenProfile?: (username: string) => void;
  onPlayFromPosition?: (state: GameState) => void;
}

const QUALITY_STYLES: Record<MoveQuality, { label: string; symbol: string; bg: string; text: string }> = {
  brilliant: { label: 'Brilliant !!', symbol: '!!', bg: 'bg-cyan-500/15 border-cyan-400/50', text: 'text-cyan-300' },
  great: { label: 'Great !', symbol: '!', bg: 'bg-emerald-500/15 border-emerald-500/40', text: 'text-emerald-300' },
  good: { label: 'Good', symbol: '✓', bg: 'bg-sky-500/15 border-sky-500/40', text: 'text-sky-300' },
  inaccuracy: { label: 'Inaccuracy ?!', symbol: '?!', bg: 'bg-amber-500/15 border-amber-500/40', text: 'text-amber-300' },
  mistake: { label: 'Mistake ?', symbol: '?', bg: 'bg-orange-500/15 border-orange-500/40', text: 'text-orange-300' },
  blunder: { label: 'Blunder ??', symbol: '??', bg: 'bg-rose-500/15 border-rose-500/40', text: 'text-rose-300' },
};

const SPEEDS = [
  { label: '0.5×', ms: 1600 },
  { label: '1×', ms: 900 },
  { label: '2×', ms: 420 },
];

export const ReplayStudioPage: React.FC<ReplayStudioPageProps> = ({
  matchId,
  localReplay = null,
  autoAnalyze = true,
  onBack,
  onOpenProfile,
  onPlayFromPosition,
}) => {
  const token = useAuthStore((s) => s.token);
  const boardTheme = useSettingsStore((s) => s.boardTheme);
  const [replay, setReplay] = useState<ReplayBundleDTO | null>(localReplay);
  const [loading, setLoading] = useState(!localReplay && Boolean(matchId));
  const [error, setError] = useState<string | null>(null);

  const [plyIndex, setPlyIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(1);
  const [rotated, setRotated] = useState(false);
  const [showPaths, setShowPaths] = useState(true);
  const [showAnalysis, setShowAnalysis] = useState(autoAnalyze);
  const [analysisRequested, setAnalysisRequested] = useState(autoAnalyze);
  const [copiedLink, setCopiedLink] = useState(false);
  const [togglingPrivacy, setTogglingPrivacy] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    setShowAnalysis(autoAnalyze);
    setAnalysisRequested(autoAnalyze);
  }, [autoAnalyze, matchId, localReplay?.id]);

  useEffect(() => {
    if (localReplay) {
      setReplay(localReplay);
      setLoading(false);
      setError(null);
      setPlyIndex(localReplay.moves.length);
      return;
    }
    if (!matchId) {
      setError('No match selected for replay.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getReplay(matchId, token)
      .then((res) => {
        if (cancelled) return;
        setReplay(res.replay);
        setPlyIndex(res.replay.moves.length);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load match replay.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, localReplay, token]);

  const isFourPlayer = (replay?.players.length ?? 2) === 4;

  const fourPlayerStates = useMemo<GameState[]>(() => {
    if (!replay || !isFourPlayer) return [];
    const states: GameState[] = [{ ...replay.initial_state, moveHistory: [] }];
    let cur = states[0];
    for (const m of replay.moves) {
      try {
        cur = applyMove(cur, m.action);
      } catch {
        break;
      }
      states.push(cur);
    }
    return states;
  }, [replay, isFourPlayer]);

  const [analysis, setAnalysis] = useState<MatchAnalysisReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisCancelled, setAnalysisCancelled] = useState(!autoAnalyze);
  const workerRef = React.useRef<Worker | null>(null);

  const cancelWorkerAnalysis = () => {
    workerRef.current?.terminate();
    workerRef.current = null;
    setAnalyzing(false);
    setAnalysisCancelled(true);
  };

  useEffect(() => {
    if (!replay || isFourPlayer || replay.status === 'playing' || !analysisRequested) {
      setAnalysis(null);
      setAnalyzing(false);
      if (!analysisRequested) setAnalysisCancelled(true);
      return;
    }
    const initial = { ...replay.initial_state, moveHistory: [] };
    setAnalysisCancelled(false);

    if (typeof Worker !== 'undefined') {
      setAnalyzing(true);
      try {
        const w = new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' });
        workerRef.current = w;
        const reqId = `replay-${replay.id}-${Date.now()}`;
        w.onmessage = (ev: MessageEvent<{ ok: boolean; type?: string; requestId?: string; analysis?: MatchAnalysisReport }>) => {
          if (ev.data?.type === 'analyze_replay' && ev.data.requestId === reqId) {
            if (ev.data.ok && ev.data.analysis) {
              setAnalysis(ev.data.analysis);
            } else {
              setAnalysis(analyzeMatchReplay(initial, replay.moves));
            }
            setAnalyzing(false);
            w.terminate();
            workerRef.current = null;
          }
        };
        w.onerror = () => {
          setAnalysis(analyzeMatchReplay(initial, replay.moves));
          setAnalyzing(false);
          w.terminate();
          workerRef.current = null;
        };
        w.postMessage({ type: 'analyze_replay', requestId: reqId, initialState: initial, moves: replay.moves });
        return () => {
          w.terminate();
          workerRef.current = null;
        };
      } catch {
        setAnalysis(analyzeMatchReplay(initial, replay.moves));
        setAnalyzing(false);
      }
    } else {
      setAnalysis(analyzeMatchReplay(initial, replay.moves));
      setAnalyzing(false);
    }
  }, [replay, isFourPlayer, analysisRequested]);

  const maxPly = replay?.moves.length ?? 0;

  // Autoplay loop
  useEffect(() => {
    if (!playing) return;
    if (plyIndex >= maxPly) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setPlyIndex((p) => Math.min(maxPly, p + 1));
    }, SPEEDS[speedIdx].ms);
    return () => window.clearTimeout(timer);
  }, [playing, plyIndex, maxPly, speedIdx]);

  // Keyboard arrow stepping
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') {
        setPlaying(false);
        setPlyIndex((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        setPlaying(false);
        setPlyIndex((p) => Math.min(maxPly, p + 1));
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maxPly]);

  const handleTogglePrivacy = async () => {
    if (!replay || !token || !replay.can_toggle_privacy) return;
    setTogglingPrivacy(true);
    try {
      const nextPublic = !replay.is_public_replay;
      const res = await api.setReplayPrivacy(replay.id, nextPublic, token);
      setReplay({ ...replay, is_public_replay: res.is_public_replay });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update privacy setting.');
    } finally {
      setTogglingPrivacy(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!replay) return;
    const url = `${window.location.origin}${window.location.pathname}?replay=${replay.id}`;
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const fallbackStates = useMemo<GameState[]>(() => {
    if (!replay || analysis || isFourPlayer) return [];
    const states: GameState[] = [{ ...replay.initial_state, moveHistory: [] }];
    let cur = states[0];
    for (const m of replay.moves) {
      try {
        cur = applyMove(cur, m.action);
      } catch {
        break;
      }
      states.push(cur);
    }
    return states;
  }, [replay, analysis, isFourPlayer]);

  if (loading || (analyzing && !analysis)) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center">
        <div className="pc-panel space-y-3 rounded-xl p-6">
          <p className="text-sm font-semibold text-[var(--pc-text)]">
            {loading ? 'Loading match replay…' : 'Running off-thread PathBot tactical analysis…'}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--pc-elevated)]">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-[#8B5CF6]" />
          </div>
          {analyzing && (
            <button
              type="button"
              onClick={cancelWorkerAnalysis}
              className="rounded-lg border border-[var(--pc-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
            >
              Cancel Analysis &amp; View Board
            </button>
          )}
        </div>
      </div>
    );
  }

  if (error || !replay || (!isFourPlayer && !analysis && !analysisCancelled)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-rose-200">{error || 'Replay unavailable.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--pc-elevated)] px-4 py-2 text-xs font-bold text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  const stateList = isFourPlayer ? fourPlayerStates : analysis ? analysis.states : fallbackStates;
  const currentBoardState = stateList[Math.min(plyIndex, stateList.length - 1)];
  const finalBoardState = stateList[stateList.length - 1] ?? currentBoardState;
  const detectedOpening = finalBoardState ? detectOpening(finalBoardState) : null;
  const currentPlyAnalysis = !isFourPlayer && analysis && plyIndex > 0 ? analysis.plies[plyIndex - 1] : null;
  const fourPlayerDistances = isFourPlayer ? getAllShortestDistances(currentBoardState) : [];
  const fourSeatColors = ['#8B5CF6', '#22D3EE', '#F59E0B', '#F43F5E'];

  const handleExportPoster = () => {
    if (!finalBoardState) return;
    exportMatchPosterPng({
      state: finalBoardState,
      modeLabel: `${replay.mode.toUpperCase()} · ${replay.board_size}×${replay.board_size}`,
      headline:
        replay.winner_seat !== null
          ? `${replay.players[replay.winner_seat].display_name} Wins`
          : 'Match Drawn',
      reasonText: replay.win_reason ? replay.win_reason.replace('_', ' ') : 'Completed match',
      players: replay.players.map((pl, idx) => ({
        name: pl.display_name,
        elo: pl.elo_rating,
        avatarColor: fourSeatColors[idx] ?? pl.avatar_color,
        accuracy: !isFourPlayer && analysis ? analysis.playerAccuracy[idx] : undefined,
        isWinner: replay.winner_seat === idx,
      })),
      totalPlies: replay.total_plies,
      openingName: detectedOpening?.name ?? null,
      themeId: boardTheme,
    });
    setExportNotice('Match Poster PNG downloaded!');
    window.setTimeout(() => setExportNotice(null), 2600);
  };

  const handleExportVideo = async () => {
    if (exportingVideo || stateList.length === 0) return;
    setExportingVideo(true);
    setExportProgress(0);
    setExportNotice(null);
    const title = replay.players.map((p) => p.display_name).join(' vs ');
    const res = await exportReplayVideoWebm({
      states: stateList,
      title,
      themeId: boardTheme,
      onProgress: setExportProgress,
    });
    setExportingVideo(false);
    setExportNotice(res.ok ? 'Animated Replay Clip (.webm) exported!' : res.error || 'Export unavailable.');
    window.setTimeout(() => setExportNotice(null), 3200);
  };

  // Normalize eval into 5%..95% visual bar for P0 (Violet) vs P1 (Cyan)
  const rawEval = currentPlyAnalysis?.evalP0 ?? 0;
  const p0Pct = Math.max(6, Math.min(94, 50 + rawEval * 0.9));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-5 pb-24 lg:py-7 lg:pb-8">
      {exportNotice && (
        <div className="mb-3 rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/12 px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)]">
          {exportNotice}
        </div>
      )}
      {/* Header Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight text-[var(--pc-text)]">
                Replay Studio &amp; AI Analysis
              </h1>
              <span className="rounded-full bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#A78BFA]">
                {replay.mode}
              </span>
              {detectedOpening && (
                <span
                  data-testid="replay-opening-badge"
                  title={detectedOpening.description}
                  className="inline-flex items-center gap-1 rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#0E7490] dark:text-[#67E8F9]"
                >
                  <span className="rounded bg-[#22D3EE]/20 px-1 text-[9px] uppercase">{detectedOpening.badge}</span>
                  <span>{detectedOpening.name}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--pc-text-muted)]">
              {replay.board_size}×{replay.board_size} · {replay.total_plies} plies ·{' '}
              {replay.winner_seat !== null
                ? `${replay.players[replay.winner_seat].display_name} won (${replay.win_reason?.replace('_', ' ')})`
                : 'Draw'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {replay.can_toggle_privacy && (
            <button
              type="button"
              data-testid="replay-privacy-toggle"
              disabled={togglingPrivacy}
              onClick={handleTogglePrivacy}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                replay.is_public_replay
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              {replay.is_public_replay ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              {replay.is_public_replay ? 'Public Replay' : 'Private Replay'}
            </button>
          )}
          {!localReplay && (
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2 text-xs font-semibold text-[var(--pc-text)] hover:border-[#8B5CF6]/50"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Link Copied' : 'Share Replay'}
            </button>
          )}
          <button
            type="button"
            data-testid="replay-export-poster-btn"
            onClick={handleExportPoster}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-600 transition hover:bg-amber-500/20 dark:text-amber-300"
          >
            <Download className="h-3.5 w-3.5" /> Poster PNG
          </button>
          <button
            type="button"
            data-testid="replay-export-video-btn"
            disabled={exportingVideo}
            onClick={() => void handleExportVideo()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/12 px-3 py-2 text-xs font-semibold text-[#0E7490] transition hover:bg-[#22D3EE]/20 disabled:opacity-60 dark:text-[#67E8F9]"
          >
            <Video className="h-3.5 w-3.5" />
            {exportingVideo ? `Exporting ${exportProgress}%…` : 'Export Clip (.webm)'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!analysisRequested && !isFourPlayer) {
                setAnalysisRequested(true);
                setShowAnalysis(true);
              } else {
                setShowAnalysis((v) => !v);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]"
          >
            {showAnalysis && analysisRequested ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {!analysisRequested && !isFourPlayer
              ? 'Run AI Analysis'
              : showAnalysis
                ? 'Hide Analysis'
                : 'Show Analysis'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
        {/* Left: Board + Eval Bar + Timeline Controls */}
        <div className="space-y-4">
          {/* Players & Shortest Path Banner */}
          <div className="grid grid-cols-2 gap-3">
            {replay.players.map((p, seat) => {
              const isWinner = replay.winner_seat === seat;
              const dist = isFourPlayer
                ? fourPlayerDistances[seat] ?? 0
                : seat === 0
                  ? currentPlyAnalysis?.p0Distance ?? replay.board_size - 1
                  : currentPlyAnalysis?.p1Distance ?? replay.board_size - 1;
              return (
                <button
                  key={seat}
                  type="button"
                  onClick={() => onOpenProfile?.(p.username)}
                  className="flex items-center justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3.5 py-2.5 text-left transition hover:border-[#8B5CF6]/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full"
                      style={{ backgroundColor: fourSeatColors[seat] ?? '#8B5CF6' }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-xs font-bold text-[var(--pc-text)]">
                        {p.display_name}
                        {isWinner && <Trophy className="h-3.5 w-3.5 text-amber-400" />}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]" title="Heuristic accuracy estimate based on PathBot evaluation">
                        {!isFourPlayer && analysis ? `Est. Acc ${analysis.playerAccuracy[seat]}% · ` : ''}
                        Walls {currentBoardState.players[seat]?.wallsRemaining ?? 0}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono-num text-xs font-bold text-[var(--pc-text)]">{dist} steps</div>
                    <div className="text-[10px] text-[var(--pc-text-muted)]">shortest path</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Advantage Evaluation Bar & Interactive Eval Chart */}
          {showAnalysis && !isFourPlayer && analysis && (
            <div className="space-y-2.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="text-[#A78BFA]">{replay.players[0].display_name}</span>
                <span className="font-mono-num text-[var(--pc-text-muted)]">
                  Eval: {rawEval > 0 ? `+${rawEval.toFixed(1)}` : rawEval.toFixed(1)} (heuristic)
                </span>
                <span className="text-[#22D3EE]">{replay.players[1].display_name}</span>
              </div>
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#22D3EE]/70">
                <div
                  className="h-full bg-[#8B5CF6] transition-all duration-300"
                  style={{ width: `${p0Pct}%` }}
                />
              </div>
              {analysis.plies.length > 1 && (
                <svg
                  viewBox="0 0 320 56"
                  className="h-14 w-full cursor-pointer rounded-lg bg-[var(--pc-bg)]/60"
                  role="img"
                  aria-label="Position evaluation chart"
                >
                  <line x1="0" y1="28" x2="320" y2="28" stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
                  <polyline
                    fill="none"
                    stroke="#8B5CF6"
                    strokeWidth="2"
                    points={analysis.plies
                      .map((p, idx) => {
                        const x = (idx / Math.max(1, analysis.plies.length - 1)) * 312 + 4;
                        const clamped = Math.max(-50, Math.min(50, p.evalP0));
                        const y = 28 - (clamped / 50) * 22;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                  {analysis.plies.map((p, idx) => {
                    const x = (idx / Math.max(1, analysis.plies.length - 1)) * 312 + 4;
                    const clamped = Math.max(-50, Math.min(50, p.evalP0));
                    const y = 28 - (clamped / 50) * 22;
                    const isCurrent = plyIndex === p.ply;
                    return (
                      <circle
                        key={p.ply}
                        cx={x}
                        cy={y}
                        r={isCurrent ? 4.2 : 2.2}
                        fill={isCurrent ? '#22D3EE' : '#A78BFA'}
                        onClick={() => {
                          setPlaying(false);
                          setPlyIndex(p.ply);
                        }}
                      />
                    );
                  })}
                </svg>
              )}
            </div>
          )}

          {/* SVG Board */}
          <GameBoard
            game={currentBoardState}
            inputMode="pawn"
            pendingWall={null}
            onMove={() => {}}
            onSelectPendingWall={() => {}}
            disabled
            rotated={rotated}
            highlightShortestPath={showPaths}
          />

          {/* Playback & Timeline Controls */}
          <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
            <div className="mb-3 flex items-center gap-3">
              <span className="font-mono-num text-xs font-bold text-[var(--pc-text-muted)]">
                Ply {plyIndex} / {maxPly}
              </span>
              <input
                type="range"
                aria-label="Replay timeline"
                min={0}
                max={maxPly}
                value={plyIndex}
                onChange={(e) => {
                  setPlaying(false);
                  setPlyIndex(Number(e.target.value));
                }}
                className="h-2 flex-1 cursor-pointer accent-[#8B5CF6]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="First move"
                  onClick={() => {
                    setPlaying(false);
                    setPlyIndex(0);
                  }}
                  className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] hover:border-[#8B5CF6]/50"
                >
                  <ChevronFirst className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Previous move"
                  onClick={() => {
                    setPlaying(false);
                    setPlyIndex((p) => Math.max(0, p - 1));
                  }}
                  className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] hover:border-[#8B5CF6]/50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="replay-autoplay-btn"
                  onClick={() => {
                    if (plyIndex >= maxPly) setPlyIndex(0);
                    setPlaying((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {playing ? 'Pause' : 'Autoplay'}
                </button>
                <button
                  type="button"
                  aria-label="Next move"
                  onClick={() => {
                    setPlaying(false);
                    setPlyIndex((p) => Math.min(maxPly, p + 1));
                  }}
                  className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] hover:border-[#8B5CF6]/50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Last move"
                  onClick={() => {
                    setPlaying(false);
                    setPlyIndex(maxPly);
                  }}
                  className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-2 text-[var(--pc-text)] hover:border-[#8B5CF6]/50"
                >
                  <ChevronLast className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {SPEEDS.map((sp, i) => (
                  <button
                    key={sp.label}
                    type="button"
                    onClick={() => setSpeedIdx(i)}
                    className={`rounded-lg px-2.5 py-1.5 font-mono-num text-xs font-bold transition ${
                      speedIdx === i
                        ? 'bg-[#8B5CF6]/20 text-[#A78BFA] ring-1 ring-[#8B5CF6]/50'
                        : 'bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setRotated((r) => !r)}
                  title="Rotate board"
                  className={`rounded-lg border p-2 text-xs ${
                    rotated
                      ? 'border-[#8B5CF6]/50 bg-[#8B5CF6]/15 text-[#A78BFA]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowPaths((v) => !v)}
                  title="Toggle shortest path overlay"
                  className={`rounded-lg border p-2 text-xs ${
                    showPaths
                      ? 'border-[#22D3EE]/50 bg-[#22D3EE]/15 text-[#22D3EE]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Route className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: AI Analysis & Move Notation Log */}
        <div className="space-y-4">
          {showAnalysis && !isFourPlayer && analysis && (
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#8B5CF6]" />
                <h2 className="text-sm font-bold text-[var(--pc-text)]">AI Tactical Breakdown</h2>
              </div>

              {/* Move Classification Summary */}
              <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 p-2 text-center">
                <div>
                  <div className="text-[10px] font-bold text-cyan-400">!!</div>
                  <div className="font-mono-num text-[11px] font-extrabold text-[var(--pc-text)]">
                    {analysis.summary.brilliantMoves[0]} / {analysis.summary.brilliantMoves[1]}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-emerald-400">!</div>
                  <div className="font-mono-num text-[11px] font-extrabold text-[var(--pc-text)]">
                    {analysis.summary.bestMoves[0]} / {analysis.summary.bestMoves[1]}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-amber-400">?!</div>
                  <div className="font-mono-num text-[11px] font-extrabold text-[var(--pc-text)]">
                    {analysis.summary.inaccuracies[0]} / {analysis.summary.inaccuracies[1]}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-rose-400">??</div>
                  <div className="font-mono-num text-[11px] font-extrabold text-[var(--pc-text)]">
                    {analysis.summary.blunders[0]} / {analysis.summary.blunders[1]}
                  </div>
                </div>
              </div>

              {currentPlyAnalysis ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-sm font-extrabold text-[var(--pc-text)]">
                      #{currentPlyAnalysis.ply} · {currentPlyAnalysis.notation}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${QUALITY_STYLES[currentPlyAnalysis.quality].bg} ${QUALITY_STYLES[currentPlyAnalysis.quality].text}`}
                    >
                      {QUALITY_STYLES[currentPlyAnalysis.quality].label}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[var(--pc-text-muted)]">
                    {currentPlyAnalysis.explanation}
                  </p>

                  {currentPlyAnalysis.alternatives.length > 0 && (
                    <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 p-3">
                      <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                        Alternative Legal Moves
                      </div>
                      <div className="space-y-1.5">
                        {currentPlyAnalysis.alternatives.map((alt) => (
                          <div
                            key={alt.notation}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-mono-num font-bold text-[var(--pc-text)]">
                              {alt.notation}{' '}
                              <span className="font-sans font-normal text-[var(--pc-text-muted)]">
                                ({alt.action.type === 'wall' ? 'Wall' : 'Pawn'})
                              </span>
                            </span>
                            <span
                              className={`font-mono-num font-semibold ${
                                alt.advantageOverPlayed > 2 ? 'text-emerald-400' : 'text-[var(--pc-text-muted)]'
                              }`}
                            >
                              {alt.advantageOverPlayed >= 0 ? `+${alt.advantageOverPlayed}` : alt.advantageOverPlayed}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[var(--pc-text-muted)]">
                  Starting position. Step forward or press Autoplay to inspect shortest paths, wall efficiency, and tactical turning points.
                </p>
              )}

              {onPlayFromPosition && (
                <button
                  type="button"
                  data-testid="retry-position-btn"
                  onClick={() => {
                    const isErrorPly =
                      currentPlyAnalysis &&
                      (currentPlyAnalysis.quality === 'blunder' ||
                        currentPlyAnalysis.quality === 'mistake' ||
                        currentPlyAnalysis.quality === 'inaccuracy');
                    const targetState = isErrorPly
                      ? stateList[Math.max(0, plyIndex - 1)]
                      : currentBoardState;
                    if (targetState) onPlayFromPosition(targetState);
                  }}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#8B5CF6] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#7C3AED]"
                >
                  <Swords className="h-3.5 w-3.5" />
                  {currentPlyAnalysis &&
                  (currentPlyAnalysis.quality === 'blunder' ||
                    currentPlyAnalysis.quality === 'mistake' ||
                    currentPlyAnalysis.quality === 'inaccuracy')
                    ? 'Retry This Move vs PathBot'
                    : 'Play From Here vs PathBot'}
                </button>
              )}

              {analysis.turningPoints.length > 0 && (
                <div className="mt-4 border-t border-[var(--pc-border)] pt-3">
                  <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                    Critical Turning Points
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.turningPoints.slice(0, 8).map((tp) => (
                      <button
                        key={tp.ply}
                        type="button"
                        onClick={() => {
                          setPlaying(false);
                          setPlyIndex(tp.ply);
                        }}
                        className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono-num text-[11px] font-bold text-amber-300 hover:bg-amber-500/20"
                      >
                        Ply {tp.ply} ({tp.notation})
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Move & Wall History List */}
          <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--pc-text)]">Move &amp; Wall History</h2>
              {analysis && (
                <span className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                  Walls: {analysis.summary.wallsPlaced[0]} / {analysis.summary.wallsPlaced[1]}
                </span>
              )}
            </div>
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {isFourPlayer ? (
                replay.moves.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--pc-text-muted)]">No moves recorded in this match.</p>
                ) : (
                  replay.moves.map((m) => (
                    <button
                      key={m.ply}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setPlyIndex(m.ply);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs transition ${
                        plyIndex === m.ply
                          ? 'bg-[#8B5CF6]/20 text-[var(--pc-text)] ring-1 ring-[#8B5CF6]/40'
                          : 'hover:bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num w-6 text-[11px] opacity-70">{m.ply}.</span>
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: fourSeatColors[m.playerId] ?? '#8B5CF6' }}
                        />
                        <span className="font-mono-num font-bold text-[var(--pc-text)]">{m.notation}</span>
                      </div>
                      <span className="text-[10px] text-[var(--pc-text-muted)]">
                        {replay.players[m.playerId]?.display_name}
                      </span>
                    </button>
                  ))
                )
              ) : !analysis || analysis.plies.length === 0 ? (
                <p className="py-4 text-center text-xs text-[var(--pc-text-muted)]">No moves recorded in this match.</p>
              ) : (
                analysis.plies.map((p) => {
                  const active = plyIndex === p.ply;
                  return (
                    <button
                      key={p.ply}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        setPlyIndex(p.ply);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs transition ${
                        active
                          ? 'bg-[#8B5CF6]/20 text-[var(--pc-text)] ring-1 ring-[#8B5CF6]/40'
                          : 'hover:bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num w-6 text-[11px] opacity-70">{p.ply}.</span>
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: p.playerId === 0 ? '#8B5CF6' : '#22D3EE' }}
                        />
                        <span className="font-mono-num font-bold text-[var(--pc-text)]">{p.notation}</span>
                        {p.action.type === 'wall' && (
                          <span className="rounded bg-[var(--pc-bg)] px-1.5 py-0.5 text-[10px]">Wall</span>
                        )}
                      </div>
                      <span className={`text-[10px] font-bold ${QUALITY_STYLES[p.quality].text}`}>
                        {QUALITY_STYLES[p.quality].label}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
