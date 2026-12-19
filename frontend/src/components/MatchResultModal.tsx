import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Check,
  Clock,
  Download,
  Film,
  Handshake,
  Home,
  Layers,
  RotateCcw,
  Search,
  Share2,
  ShieldOff,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { GameState } from '../game-engine/types';
import type {
  RatingChangeDTO,
  RematchStateDTO,
  TournamentContextDTO,
  UnlockedAchievementDTO,
} from '../services/api';
import { copyToClipboard } from '../services/debug';
import { soundManager } from '../services/sound';
import { useSettingsStore } from '../stores/useSettingsStore';
import { exportMatchPosterPng } from '../utils/matchExport';

export interface MatchResultParticipant {
  seat: number;
  name: string;
  avatarColor: string;
  wallsUsed: number;
  wallsRemaining: number;
  wallsTotal: number;
  clockMs?: number;
  eliminated?: boolean;
  isAI?: boolean;
  isViewer?: boolean;
}

export interface MatchResultModalProps {
  open: boolean;
  /** True only on the automatic first-open for this match; false when user manually reopens via "View Results". */
  playCelebration: boolean;
  onClose: () => void;

  /** Unique key per completed match so audio/haptics fire at most once per match per session */
  matchKey: string;
  modeLabel: string;
  status: 'finished' | 'abandoned' | 'cancelled';
  winnerSeat: number | null;
  winReason: string | null;
  /** Viewer's seat index, or null for spectators / local multi-human pass-and-play */
  viewerSeat: number | null;
  isSpectator?: boolean;
  isLocalPassAndPlay?: boolean;
  isFourPlayer?: boolean;
  isTimed?: boolean;

  participants: MatchResultParticipant[];
  totalPlies: number;
  durationSec: number | null;

  /** Ranked Elo changes keyed by seat index string */
  ratingChanges?: Record<string, RatingChangeDTO> | null;
  /** Achievements unlocked during this match */
  unlockedAchievements?: UnlockedAchievementDTO[];
  /** Tournament metadata when mode === 'tournament' */
  tournamentContext?: TournamentContextDTO | null;
  /** Server-authoritative online rematch state */
  rematch?: RematchStateDTO | null;

  /** Public replay shareability */
  replayMatchId?: string | null;
  isPublicReplay?: boolean;
  /** Optional final board state for 1-tap PNG Match Poster export */
  finalGameState?: GameState;
  openingName?: string | null;

  // Dynamic action callbacks — button is rendered ONLY when its callback is provided
  onRequestRematch?: () => void;
  onAcceptRematch?: () => void;
  onDeclineRematch?: () => void;
  onCancelRematch?: () => void;
  onPlayAgain?: () => void;
  onAnalyzeGame?: () => void;
  onWatchReplay?: () => void;
  onFindNewOpponent?: () => void;
  onOpenTournamentBracket?: () => void;
  onBackToLobby: () => void;
}

type OutcomeVariant =
  | 'victory'
  | 'defeat'
  | 'draw'
  | 'cancelled'
  | 'abandoned'
  | 'local_winner'
  | 'spectator_winner';

const CONFETTI_PARTICLES = [
  { id: 0, x: -42, delay: 0.02, color: '#F59E0B', size: 7, rot: 35 },
  { id: 1, x: -30, delay: 0.08, color: '#8B5CF6', size: 6, rot: -45 },
  { id: 2, x: -18, delay: 0.04, color: '#22D3EE', size: 8, rot: 70 },
  { id: 3, x: -8, delay: 0.12, color: '#FBBF24', size: 6, rot: -20 },
  { id: 4, x: 4, delay: 0.05, color: '#10B981', size: 7, rot: 55 },
  { id: 5, x: 15, delay: 0.1, color: '#F59E0B', size: 8, rot: -60 },
  { id: 6, x: 26, delay: 0.03, color: '#A78BFA', size: 6, rot: 40 },
  { id: 7, x: 38, delay: 0.09, color: '#22D3EE', size: 7, rot: -35 },
  { id: 8, x: -36, delay: 0.16, color: '#FDE68A', size: 5, rot: 85 },
  { id: 9, x: -12, delay: 0.18, color: '#EC4899', size: 6, rot: -75 },
  { id: 10, x: 12, delay: 0.14, color: '#38BDF8', size: 5, rot: 25 },
  { id: 11, x: 32, delay: 0.17, color: '#FBBF24', size: 6, rot: -50 },
];

function formatDuration(sec: number | null): string {
  if (sec === null || sec < 0) return '—';
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatClock(ms?: number): string {
  if (ms === undefined || ms < 0) return '—';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const rem = totalSec % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatOutcomeReason(
  status: 'finished' | 'abandoned' | 'cancelled',
  winReason: string | null,
  variant: OutcomeVariant,
  winnerName: string | null
): string {
  if (status === 'cancelled') {
    return 'This match was cancelled before completion. No winner was declared.';
  }
  if (status === 'abandoned') {
    return 'This match was abandoned due to inactivity. No winner was declared.';
  }
  if (variant === 'draw' || winReason === 'draw_agreement') {
    return 'Match ended in a draw by mutual agreement.';
  }
  switch (winReason) {
    case 'goal_reached':
      if (variant === 'victory') return 'You reached the opposite goal edge first.';
      if (variant === 'defeat') return `${winnerName ?? 'Your opponent'} reached the goal edge first.`;
      return `${winnerName ?? 'Winner'} reached the opposite goal edge first.`;
    case 'resignation':
      if (variant === 'victory') return 'Your opponent resigned the match.';
      if (variant === 'defeat') return 'You resigned the match.';
      return `${winnerName ?? 'Winner'} won by resignation.`;
    case 'timeout':
      if (variant === 'victory') return 'Your opponent ran out of time on the clock.';
      if (variant === 'defeat') return 'You ran out of time on the clock.';
      return `${winnerName ?? 'Winner'} won on time.`;
    case 'forfeit':
    case 'disconnect':
      if (variant === 'victory') return 'Your opponent forfeited the match.';
      if (variant === 'defeat') return 'Match ended by forfeit.';
      return `${winnerName ?? 'Winner'} won by forfeit.`;
    default:
      if (variant === 'victory') return 'You won the match.';
      if (variant === 'defeat') return `${winnerName ?? 'Your opponent'} won the match.`;
      return winnerName ? `${winnerName} won the match.` : 'Match completed.';
  }
}

function AvatarBadge({ name, color, size = 'md' }: { name: string; color: string; size?: 'sm' | 'md' }) {
  const initial = (name.trim()[0] || '?').toUpperCase();
  const dims = size === 'sm' ? 'h-7 w-7 text-xs' : 'h-10 w-10 text-sm';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-inner ring-2 ring-white/15 ${dims}`}
      style={{ backgroundColor: color || '#8B5CF6' }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

export const MatchResultModal: React.FC<MatchResultModalProps> = ({
  open,
  playCelebration,
  onClose,
  matchKey,
  modeLabel,
  status,
  winnerSeat,
  winReason,
  viewerSeat,
  isSpectator = false,
  isLocalPassAndPlay = false,
  isFourPlayer = false,
  isTimed = false,
  participants,
  totalPlies,
  durationSec,
  ratingChanges,
  unlockedAchievements = [],
  tournamentContext,
  rematch,
  replayMatchId,
  isPublicReplay = false,
  finalGameState,
  openingName,
  onRequestRematch,
  onAcceptRematch,
  onDeclineRematch,
  onCancelRematch,
  onPlayAgain,
  onAnalyzeGame,
  onWatchReplay,
  onFindNewOpponent,
  onOpenTournamentBracket,
  onBackToLobby,
}) => {
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const animationIntensity = useSettingsStore((s) => s.animationIntensity);
  const soundEnabled = useSettingsStore((s) => s.soundEnabled);
  const equippedVictoryAura = useSettingsStore((s) => s.equippedVictoryAura);
  const noMotion = reducedMotion || animationIntensity === 'off';

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const celebratedKeyRef = useRef<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [rematchCountdownSec, setRematchCountdownSec] = useState<number | null>(null);

  const winnerParticipant =
    winnerSeat !== null ? participants.find((p) => p.seat === winnerSeat) ?? null : null;

  const variant: OutcomeVariant = useMemo(() => {
    if (status === 'cancelled') return 'cancelled';
    if (status === 'abandoned') return 'abandoned';
    if (winnerSeat === null || winReason === 'draw_agreement') return 'draw';
    if (isSpectator) return 'spectator_winner';
    if (isLocalPassAndPlay || viewerSeat === null) return 'local_winner';
    return winnerSeat === viewerSeat ? 'victory' : 'defeat';
  }, [status, winnerSeat, winReason, isSpectator, isLocalPassAndPlay, viewerSeat]);

  const isVictoryVisual = variant === 'victory' || variant === 'local_winner';
  const showConfetti = isVictoryVisual && playCelebration && !noMotion;

  // Trigger sound & optional haptic feedback ONCE per completed match when automatically opened
  useEffect(() => {
    if (!open || !playCelebration) return;
    if (celebratedKeyRef.current === matchKey) return;
    celebratedKeyRef.current = matchKey;

    if (soundEnabled) {
      if (variant === 'victory' || variant === 'local_winner') {
        soundManager.play('win');
      } else if (variant === 'defeat') {
        soundManager.play('defeat');
      } else if (variant === 'draw') {
        soundManager.play('draw');
      }
    }

    if (
      (variant === 'victory' || variant === 'local_winner') &&
      !noMotion &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      try {
        navigator.vibrate([30, 40, 55]);
      } catch {
        // ignore unsupported browsers
      }
    }
  }, [open, playCelebration, matchKey, variant, soundEnabled, noMotion]);

  // Body scroll lock & Escape-to-dismiss & focus management
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Move focus into the dialog for screen readers & keyboard users
    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Live rematch expiry countdown
  useEffect(() => {
    if (!open || !rematch || rematch.status !== 'pending' || !rematch.expires_at) {
      setRematchCountdownSec(null);
      return;
    }
    const update = () => {
      const remMs = new Date(rematch.expires_at!).getTime() - Date.now();
      setRematchCountdownSec(Math.max(0, Math.ceil(remMs / 1000)));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [open, rematch?.status, rematch?.expires_at]);

  const headline = useMemo(() => {
    if (tournamentContext?.viewer_outcome === 'champion') return 'TOURNAMENT CHAMPION!';
    if (tournamentContext?.viewer_outcome === 'advanced') return 'VICTORY · ADVANCED!';
    if (tournamentContext?.viewer_outcome === 'eliminated') return 'ELIMINATED';
    switch (variant) {
      case 'victory':
        return 'VICTORY!';
      case 'local_winner':
        return `${winnerParticipant?.name ?? 'PLAYER'} WINS!`;
      case 'spectator_winner':
        return `${winnerParticipant?.name ?? 'WINNER'} WINS`;
      case 'defeat':
        return 'DEFEAT';
      case 'draw':
        return 'DRAW';
      case 'cancelled':
        return 'MATCH CANCELLED';
      case 'abandoned':
        return 'MATCH ABANDONED';
    }
  }, [variant, winnerParticipant?.name, tournamentContext?.viewer_outcome]);

  const reasonText = useMemo(
    () => formatOutcomeReason(status, winReason, variant, winnerParticipant?.name ?? null),
    [status, winReason, variant, winnerParticipant?.name]
  );

  const playerCount = Math.max(2, participants.length);
  const fullTurns = Math.ceil(totalPlies / playerCount);

  const viewerRatingChange =
    viewerSeat !== null && ratingChanges ? ratingChanges[String(viewerSeat)] ?? null : null;

  const handleShareResult = async () => {
    const names = participants.map((p) => p.name).join(' vs ');
    const summaryParts = [
      `PathClash · ${modeLabel}`,
      `${names}`,
      `Result: ${headline} (${reasonText})`,
      `Moves: ${totalPlies} (${fullTurns} turns)`,
    ];
    // Respect replay privacy: include shareable URL ONLY when replay is explicitly public
    if (replayMatchId && isPublicReplay && typeof window !== 'undefined') {
      const url = `${window.location.origin}/?replay=${encodeURIComponent(replayMatchId)}`;
      summaryParts.push(`Replay: ${url}`);
    }
    const text = summaryParts.join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2200);
    }
  };

  // Rematch state helpers
  const viewerAcceptedRematch = Boolean(
    rematch && viewerSeat !== null && rematch.accepted_seats.includes(viewerSeat)
  );
  const isRematchPending = rematch?.status === 'pending';
  const showRematchSection = Boolean(
    rematch && !isSpectator && !tournamentContext && status === 'finished'
  );

  // Accent theme per outcome
  const headerAccentClass =
    isVictoryVisual
      ? 'from-amber-500/20 via-amber-400/5 to-transparent border-amber-400/35'
      : variant === 'defeat'
        ? 'from-slate-500/15 via-rose-500/5 to-transparent border-slate-500/30'
        : variant === 'draw'
          ? 'from-cyan-500/15 via-slate-500/5 to-transparent border-cyan-400/30'
          : 'from-slate-600/20 via-slate-800/10 to-transparent border-slate-600/30';

  const headlineColorClass =
    isVictoryVisual
      ? 'bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent'
      : variant === 'defeat'
        ? 'text-slate-100'
        : variant === 'draw'
          ? 'text-cyan-200'
          : 'text-slate-200';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="match-result-backdrop"
          initial={noMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={noMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          data-testid="match-result-backdrop"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#060913]/72 backdrop-blur-sm p-0 sm:p-4"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="match-result-title"
            data-testid="online-match-result"
            data-outcome={variant}
            onClick={(e) => e.stopPropagation()}
            initial={noMotion ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={noMotion ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.97 }}
            transition={
              noMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 360, damping: 28 }
            }
            className="pc-always-dark relative flex w-full sm:max-w-lg max-h-[90dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-[#243252] bg-[#0B1224] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)] outline-none"
          >
            {/* Mobile bottom-sheet grab handle */}
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-slate-600/70" />
            </div>

            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close match result"
              data-testid="close-result-modal-btn"
              className="absolute right-3 top-3 z-20 inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700/80 bg-[#0F172A]/85 text-slate-300 transition hover:border-slate-500 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Scrollable modal body */}
            <div className="overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
              {/* Hero Header Banner */}
              <div
                className={`relative overflow-hidden rounded-2xl border bg-gradient-to-b px-4 py-5 text-center ${headerAccentClass}`}
              >
                {/* Victory radial glow (enhanced when equippable aura is active) */}
                {isVictoryVisual && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        equippedVictoryAura === 'aura-diamond'
                          ? 'radial-gradient(circle at 50% 26%, rgba(56,189,248,0.34) 0%, rgba(139,92,246,0.16) 44%, transparent 74%)'
                          : equippedVictoryAura === 'aura-daily'
                            ? 'radial-gradient(circle at 50% 26%, rgba(245,158,11,0.34) 0%, rgba(236,72,153,0.12) 45%, transparent 74%)'
                            : 'radial-gradient(circle at 50% 28%, rgba(245,158,11,0.24) 0%, rgba(245,158,11,0.04) 48%, transparent 72%)',
                    }}
                  />
                )}

                {showConfetti && (
                  <div
                    data-testid="victory-confetti"
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-32 overflow-hidden"
                  >
                    {CONFETTI_PARTICLES.map((p) => (
                      <motion.span
                        key={p.id}
                        initial={{ opacity: 0, x: `${p.x * 2.5}px`, y: -8, rotate: 0, scale: 0.7 }}
                        animate={{
                          opacity: [0, 1, 1, 0],
                          x: `${p.x * 4.4}px`,
                          y: [0, 38, 92, 128],
                          rotate: p.rot * 3,
                          scale: [0.8, 1.05, 0.9],
                        }}
                        transition={{ duration: 1.5, delay: p.delay, ease: 'easeOut' }}
                        className="absolute left-1/2 top-4 rounded-sm"
                        style={{
                          width: p.size,
                          height: p.size * 1.4,
                          backgroundColor: p.color,
                        }}
                      />
                    ))}
                  </div>
                )}

                {/* Mode & Tournament Context Pill */}
                <div className="relative z-10 mb-3 flex flex-wrap items-center justify-center gap-1.5">
                  <span className="rounded-full border border-slate-700/80 bg-[#0B1224]/80 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                    {modeLabel}
                  </span>
                  {tournamentContext && (
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                      {tournamentContext.tournament_title} · Round {tournamentContext.round_number}
                    </span>
                  )}
                </div>

                {/* Animated Emblem */}
                <div className="relative z-10 mx-auto mb-2.5 flex h-16 w-16 items-center justify-center">
                  {isVictoryVisual ? (
                    <motion.div
                      initial={noMotion ? false : { scale: 0.65, rotate: -8 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                      className="flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-300/50 bg-gradient-to-br from-amber-400/30 to-amber-600/20 shadow-[0_0_28px_rgba(245,158,11,0.38)]"
                    >
                      <Trophy className="h-9 w-9 text-amber-300" />
                    </motion.div>
                  ) : variant === 'defeat' ? (
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-600/60 bg-slate-800/70">
                      <ShieldOff className="h-7 w-7 text-slate-300" />
                    </div>
                  ) : variant === 'draw' ? (
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/15">
                      <Handshake className="h-7 w-7 text-cyan-300" />
                    </div>
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-600/60 bg-slate-800/70">
                      <AlertTriangle className="h-7 w-7 text-slate-300" />
                    </div>
                  )}
                </div>

                {/* Headline */}
                <h2
                  id="match-result-title"
                  className={`relative z-10 text-2xl sm:text-3xl font-extrabold tracking-tight ${headlineColorClass}`}
                >
                  {headline}
                </h2>

                {/* Winner / Opponent Identity */}
                {winnerParticipant && status === 'finished' && (
                  <div className="relative z-10 mt-2.5 inline-flex items-center gap-2 rounded-full border border-slate-700/80 bg-[#0B1224]/75 px-3 py-1">
                    <AvatarBadge
                      name={winnerParticipant.name}
                      color={winnerParticipant.avatarColor}
                      size="sm"
                    />
                    <span className="text-sm font-semibold text-white">
                      {variant === 'defeat'
                        ? `Winner: ${winnerParticipant.name}`
                        : winnerParticipant.name}
                    </span>
                  </div>
                )}

                {/* Actual reason & encouraging defeat copy */}
                <p className="relative z-10 mt-2 text-sm text-slate-300">{reasonText}</p>
                {variant === 'defeat' && (
                  <p className="relative z-10 mt-1 text-xs font-medium italic text-slate-400">
                    Every match is a lesson.
                  </p>
                )}
              </div>

              {/* Pro-Max Animated Elo & Clash RP Breakdown Banner */}
              {viewerRatingChange && (() => {
                const bd = viewerRatingChange.breakdown ?? {};
                const after = viewerRatingChange.rating_after;
                const tiers = [
                  { floor: 0, ceil: 1100, label: 'Bronze', next: 'Silver' },
                  { floor: 1100, ceil: 1300, label: 'Silver', next: 'Gold' },
                  { floor: 1300, ceil: 1500, label: 'Gold', next: 'Platinum' },
                  { floor: 1500, ceil: 1700, label: 'Platinum', next: 'Diamond' },
                  { floor: 1700, ceil: 1900, label: 'Diamond', next: 'Grandmaster' },
                ];
                const curTier = tiers.find((t) => after < t.ceil) ?? { floor: 1900, ceil: 2400, label: 'Grandmaster', next: null };
                const pct = curTier.next
                  ? Math.max(2, Math.min(100, Math.round(((after - curTier.floor) / (curTier.ceil - curTier.floor)) * 100)))
                  : 100;
                const ptsLeft = curTier.next ? Math.max(0, curTier.ceil - after) : 0;
                const rpGain = viewerRatingChange.rp_delta ?? bd.rp_delta ?? 0;

                const chips: Array<{ label: string; cls: string }> = [];
                if (bd.is_placement) {
                  chips.push({
                    label: `Placement ${bd.placement_game ?? ''}/5 (K=${bd.k_factor ?? 64})`,
                    cls: 'border-violet-500/40 bg-violet-500/15 text-violet-200',
                  });
                }
                if (typeof bd.base_delta === 'number' && bd.base_delta !== 0) {
                  chips.push({
                    label: `Base ${bd.base_delta > 0 ? `+${bd.base_delta}` : bd.base_delta}`,
                    cls: bd.base_delta > 0 ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200' : 'border-rose-500/35 bg-rose-500/12 text-rose-200',
                  });
                }
                if (bd.upset_bonus && bd.upset_bonus > 0) {
                  chips.push({ label: `⚔️ Upset +${bd.upset_bonus}`, cls: 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200' });
                }
                if (bd.streak_bonus && bd.streak_bonus > 0) {
                  chips.push({ label: `🔥 Streak +${bd.streak_bonus}`, cls: 'border-amber-500/40 bg-amber-500/15 text-amber-200' });
                }
                if (bd.dominant_bonus && bd.dominant_bonus > 0) {
                  chips.push({ label: `⚡ Dominant +${bd.dominant_bonus}`, cls: 'border-sky-500/35 bg-sky-500/12 text-sky-200' });
                }
                if (bd.daily_bonus && bd.daily_bonus > 0) {
                  chips.push({ label: `☀️ Daily +${bd.daily_bonus}`, cls: 'border-yellow-500/40 bg-yellow-500/15 text-yellow-200' });
                }
                if (bd.shield_saved) {
                  chips.push({ label: `🛡️ Demotion Shield Saved (${bd.shield_remaining ?? 0} left)`, cls: 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200' });
                }
                if (bd.bot_capped) {
                  chips.push({ label: 'Bot Cap 1550 · Play PvP for Diamond', cls: 'border-slate-500/40 bg-slate-700/40 text-slate-200' });
                }
                if (rpGain > 0) {
                  chips.push({ label: `+${rpGain} Clash RP`, cls: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-200' });
                }

                return (
                  <div
                    data-testid="elo-change-banner"
                    className="mt-3.5 space-y-2.5 rounded-xl border border-violet-500/30 bg-[#0F172A] px-4 py-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                        <Sparkles className="h-4 w-4 text-violet-400" />
                        <span>{bd.promoted ? `Promoted to ${curTier.label}!` : 'Ranked Rating'}</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-sm">
                        <span className="text-slate-400">{viewerRatingChange.rating_before}</span>
                        <span className="text-slate-600">→</span>
                        <span className="font-bold text-white">{after}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-extrabold ${
                            viewerRatingChange.delta > 0
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : viewerRatingChange.delta < 0
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-slate-700/60 text-slate-300'
                          }`}
                        >
                          {viewerRatingChange.delta > 0
                            ? `+${viewerRatingChange.delta}`
                            : viewerRatingChange.delta}
                        </span>
                      </div>
                    </div>

                    {chips.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {chips.map((c) => (
                          <span
                            key={c.label}
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${c.cls}`}
                          >
                            {c.label}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Animated Division Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400">
                        <span>{curTier.label}</span>
                        <span>
                          {curTier.next ? `${ptsLeft} pts to ${curTier.next}` : 'Peak Division'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <motion.div
                          initial={noMotion ? { width: `${pct}%` } : { width: '0%' }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.7, ease: 'easeOut' }}
                          className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] via-[#22D3EE] to-emerald-400"
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Newly Unlocked Achievements (Real server unlocks ONLY) */}
              {unlockedAchievements.length > 0 && (
                <div
                  data-testid="unlocked-achievements"
                  className="mt-3.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3"
                >
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                    <Award className="h-4 w-4" />
                    Achievement{unlockedAchievements.length > 1 ? 's' : ''} Unlocked
                  </div>
                  <div className="space-y-1">
                    {unlockedAchievements.map((ach) => (
                      <div key={ach.code} className="text-xs text-amber-100">
                        <span className="font-semibold">{ach.title}</span>
                        {ach.description ? (
                          <span className="text-amber-200/80"> — {ach.description}</span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actual Match Statistics Grid */}
              <div
                data-testid="match-result-stats"
                className="mt-4 grid grid-cols-3 gap-2"
              >
                <div className="rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2.5 text-center">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Moves
                  </div>
                  <div className="mt-0.5 font-mono text-base font-bold text-white">
                    {totalPlies}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {fullTurns} {fullTurns === 1 ? 'turn' : 'turns'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2.5 text-center">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Clock className="h-3 w-3" /> Duration
                  </div>
                  <div className="mt-0.5 font-mono text-base font-bold text-white">
                    {formatDuration(durationSec)}
                  </div>
                  <div className="text-[10px] text-slate-400">elapsed</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0F172A] px-3 py-2.5 text-center">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <Layers className="h-3 w-3" /> Walls
                  </div>
                  <div className="mt-0.5 font-mono text-base font-bold text-white">
                    {participants.reduce((acc, p) => acc + p.wallsUsed, 0)}
                  </div>
                  <div className="text-[10px] text-slate-400">placed total</div>
                </div>
              </div>

              {/* Participant Breakdown (2P or 4P — honest status, never fabricating 2nd/3rd/4th) */}
              <div className="mt-3 rounded-xl border border-slate-800 bg-[#0F172A] p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <span>{isFourPlayer ? 'All 4 Players' : 'Players'}</span>
                  <span>Walls Used / Left{isTimed ? ' · Clock' : ''}</span>
                </div>
                <div className="space-y-1.5">
                  {participants.map((p) => {
                    const isWinnerRow = status === 'finished' && winnerSeat === p.seat;
                    const pRating = ratingChanges?.[String(p.seat)];
                    return (
                      <div
                        key={p.seat}
                        className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                          isWinnerRow
                            ? 'border border-amber-400/35 bg-amber-500/10'
                            : 'bg-[#0B1224]/70'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <AvatarBadge name={p.name} color={p.avatarColor} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-semibold text-slate-100">
                              <span className="truncate">{p.name}</span>
                              {p.isViewer && (
                                <span className="rounded bg-violet-500/20 px-1.5 py-0.2 text-[10px] font-bold text-violet-300">
                                  You
                                </span>
                              )}
                              {isWinnerRow && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-bold text-amber-300">
                                  Winner
                                </span>
                              )}
                              {!isWinnerRow && p.eliminated && (
                                <span className="rounded bg-slate-700/80 px-1.5 py-0.2 text-[10px] font-medium text-slate-400">
                                  Eliminated
                                </span>
                              )}
                            </div>
                            {pRating && (
                              <div className="font-mono text-[10px] text-slate-400">
                                Elo {pRating.rating_after} ({pRating.delta >= 0 ? `+${pRating.delta}` : pRating.delta})
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono text-xs text-slate-300">
                          <span>
                            {p.wallsUsed}/{p.wallsTotal}
                            <span className="text-slate-500"> ({p.wallsRemaining} left)</span>
                          </span>
                          {isTimed && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200">
                              {formatClock(p.clockMs)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Online Rematch Lifecycle Panel */}
              {showRematchSection && rematch && (
                <div
                  data-testid="rematch-panel"
                  className="mt-4 rounded-xl border border-slate-700/80 bg-[#0F172A] p-3"
                >
                  {rematch.opponent_disconnected && rematch.status !== 'accepted' && (
                    <p className="mb-2 text-xs text-amber-300">
                      Opponent appears offline — rematch requests may time out.
                    </p>
                  )}

                  {isRematchPending && viewerAcceptedRematch ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-cyan-200">
                        <span className="font-semibold">
                          Waiting for {isFourPlayer ? 'all players' : 'opponent'}…
                        </span>
                        <span className="ml-1.5 font-mono text-slate-400">
                          ({rematch.accepted_seats.length}/{rematch.required_seats.length}
                          {rematchCountdownSec !== null ? ` · ${rematchCountdownSec}s` : ''})
                        </span>
                      </div>
                      {onCancelRematch && (
                        <button
                          type="button"
                          onClick={onCancelRematch}
                          data-testid="rematch-cancel-btn"
                          className="min-h-[38px] rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
                        >
                          Cancel Request
                        </button>
                      )}
                    </div>
                  ) : isRematchPending && !viewerAcceptedRematch ? (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-amber-200">
                        Rematch requested!
                        {rematchCountdownSec !== null && (
                          <span className="ml-1.5 font-mono text-slate-400">
                            ({rematchCountdownSec}s left)
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {onAcceptRematch && (
                          <button
                            type="button"
                            onClick={onAcceptRematch}
                            data-testid="rematch-accept-btn"
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-500"
                          >
                            <Check className="h-4 w-4" /> Accept Rematch
                          </button>
                        )}
                        {onDeclineRematch && (
                          <button
                            type="button"
                            onClick={onDeclineRematch}
                            data-testid="rematch-decline-btn"
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:bg-slate-700"
                          >
                            <X className="h-4 w-4" /> Decline
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {rematch.status === 'declined' && (
                        <p data-testid="rematch-status-msg" className="text-xs text-rose-300">
                          Rematch request was declined.
                        </p>
                      )}
                      {rematch.status === 'cancelled' && (
                        <p data-testid="rematch-status-msg" className="text-xs text-slate-400">
                          Rematch request was cancelled.
                        </p>
                      )}
                      {rematch.status === 'expired' && (
                        <p data-testid="rematch-status-msg" className="text-xs text-amber-300">
                          Previous rematch request expired.
                        </p>
                      )}
                      {rematch.can_request && onRequestRematch && (
                        <button
                          type="button"
                          onClick={onRequestRematch}
                          data-testid="online-rematch-btn"
                          className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110"
                        >
                          <RotateCcw className="h-4 w-4" /> Request Rematch
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Primary & Secondary Action Buttons */}
              <div className="mt-4 space-y-2">
                {/* Offline / Computer Play Again */}
                {onPlayAgain && (
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    data-testid="play-again-btn"
                    className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110"
                  >
                    <RotateCcw className="h-4 w-4" /> Play Again
                  </button>
                )}

                {/* Tournament Bracket button (Tournament matches ONLY) */}
                {tournamentContext && onOpenTournamentBracket && (
                  <button
                    type="button"
                    onClick={onOpenTournamentBracket}
                    data-testid="tournament-bracket-btn"
                    className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:brightness-110"
                  >
                    <Trophy className="h-4 w-4" /> Tournament Bracket
                  </button>
                )}

                {/* Analyze Game + Watch Replay row */}
                {(onAnalyzeGame || onWatchReplay) && (
                  <div className="grid grid-cols-2 gap-2">
                    {onAnalyzeGame && (
                      <button
                        type="button"
                        onClick={onAnalyzeGame}
                        data-testid="analyze-game-btn"
                        className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition ${
                          variant === 'defeat'
                            ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                            : 'border border-violet-500/40 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
                        }`}
                      >
                        <BarChart3 className="h-4 w-4 shrink-0" /> Analyze Game
                      </button>
                    )}
                    {onWatchReplay && (
                      <button
                        type="button"
                        onClick={onWatchReplay}
                        data-testid="online-open-replay-btn"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 py-2 text-xs sm:text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                      >
                        <Film className="h-4 w-4 shrink-0" /> Watch Replay
                      </button>
                    )}
                  </div>
                )}

                {/* Secondary actions row: Find New Opponent, Share Result, Back to Lobby */}
                <div className="flex flex-wrap gap-2">
                  {onFindNewOpponent && (
                    <button
                      type="button"
                      onClick={onFindNewOpponent}
                      data-testid="find-new-opponent-btn"
                      className="inline-flex flex-1 min-w-[140px] min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#111B33] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0" /> Find New Opponent
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleShareResult()}
                    data-testid="share-result-btn"
                    className="inline-flex flex-1 min-w-[120px] min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#111B33] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                  >
                    {copiedShare ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied!
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5 shrink-0" /> Share Result
                      </>
                    )}
                  </button>
                  {finalGameState && (
                    <button
                      type="button"
                      onClick={() =>
                        exportMatchPosterPng({
                          state: finalGameState,
                          modeLabel,
                          headline,
                          reasonText,
                          players: participants.map((p) => ({
                            name: p.name,
                            avatarColor: p.avatarColor,
                            isWinner: winnerSeat === p.seat,
                          })),
                          totalPlies,
                          openingName: openingName ?? undefined,
                          eloDelta: viewerRatingChange?.delta ?? null,
                        })
                      }
                      data-testid="download-poster-btn"
                      className="inline-flex flex-1 min-w-[120px] min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/22"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" /> Match Poster
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onBackToLobby}
                    data-testid="back-to-lobby-btn"
                    className="inline-flex flex-1 min-w-[120px] min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700/90 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
                  >
                    <Home className="h-3.5 w-3.5 shrink-0" /> Back to Lobby
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
