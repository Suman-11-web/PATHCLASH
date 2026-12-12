import React, { useEffect, useState } from 'react';
import {
  Award,
  Flame,
  PlayCircle,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
  Trophy,
  UserRound,
} from 'lucide-react';
import { api, type PublicProfileDTO, type RatingHistoryPointDTO } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';

interface ProfilePageProps {
  username: string | null;
  onOpenReplay: (matchId: string) => void;
  onOpenAuth: (tab: 'login' | 'register') => void;
}

const EloChart: React.FC<{ history: RatingHistoryPointDTO[]; currentElo: number }> = ({
  history,
  currentElo,
}) => {
  const points =
    history.length > 0
      ? [history[0].rating_before, ...history.map((h) => h.rating_after)]
      : [currentElo, currentElo];

  const minVal = Math.min(...points) - 25;
  const maxVal = Math.max(...points) + 25;
  const range = Math.max(40, maxVal - minVal);

  const W = 520;
  const H = 150;
  const padX = 16;
  const padY = 16;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const coords = points.map((val, idx) => {
    const x = padX + (points.length === 1 ? innerW / 2 : (idx / (points.length - 1)) * innerW);
    const y = padY + innerH - ((val - minVal) / range) * innerH;
    return { x, y, val };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padY} L ${coords[0].x.toFixed(1)} ${H - padY} Z`;

  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full overflow-visible">
        <defs>
          <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#eloFill)" />
        <path d={linePath} fill="none" stroke="#8B5CF6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {coords.map((c, idx) => (
          <circle
            key={idx}
            cx={c.x}
            cy={c.y}
            r={idx === coords.length - 1 ? 4.5 : 2.5}
            fill={idx === coords.length - 1 ? '#22D3EE' : '#A78BFA'}
          />
        ))}
      </svg>
      <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-[var(--pc-text-muted)]">
        <span>Start: {points[0]}</span>
        <span>Peak in window: {Math.max(...points)}</span>
        <span className="font-bold text-[var(--pc-text)]">Current: {points[points.length - 1]}</span>
      </div>
    </div>
  );
};

export const ProfilePage: React.FC<ProfilePageProps> = ({
  username,
  onOpenReplay,
  onOpenAuth,
}) => {
  const { profile: myProfile, token } = useAuthStore();
  const targetUsername = username || myProfile?.username || null;

  const [data, setData] = useState<PublicProfileDTO | null>(null);
  const [loading, setLoading] = useState(Boolean(targetUsername));
  const [error, setError] = useState<string | null>(null);
  const [modeFilter, setModeFilter] = useState<string>('');
  const [resultFilter, setResultFilter] = useState<string>('');

  useEffect(() => {
    if (!targetUsername) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .playerProfile(targetUsername, {
        mode: modeFilter || undefined,
        result: resultFilter || undefined,
        token,
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load profile.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [targetUsername, modeFilter, resultFilter, token]);

  if (!targetUsername) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-8">
          <UserRound className="mx-auto h-10 w-10 text-[#8B5CF6]" />
          <h1 className="mt-3 text-lg font-extrabold text-[var(--pc-text)]">Your Player Profile</h1>
          <p className="mt-1.5 text-xs text-[var(--pc-text-muted)]">
            Sign in or create a free account to track your Elo rating history, achievements, puzzle streaks, and match replays.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-5 py-2.5 text-xs font-bold text-[var(--pc-text)]"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#7C3AED]"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-[var(--pc-text-muted)]">
        Loading player statistics…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 text-center text-sm text-rose-300">
        {error || 'Profile not found.'}
      </div>
    );
  }

  const p = data.profile;
  const division = p.division ?? { id: 'silver', label: 'Silver', color: '#94A3B8' };
  const unlockedCount = data.achievements.filter((a) => a.unlocked).length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 pb-24 lg:py-7 lg:pb-8">
      {/* Profile Hero */}
      <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-extrabold text-white shadow-lg"
              style={{ backgroundColor: p.avatar_color }}
            >
              {p.display_name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold text-[var(--pc-text)]">{p.display_name}</h1>
                <span
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold"
                  style={{
                    borderColor: `${division.color}66`,
                    backgroundColor: `${division.color}1A`,
                    color: division.color,
                  }}
                >
                  {division.label} Division
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                @{p.username} · Joined {new Date(data.member_since).toLocaleDateString()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Elo Rating</div>
              <div className="font-mono-num text-lg font-extrabold text-[#A78BFA]">{p.elo_rating}</div>
            </div>
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Personal Best</div>
              <div className="font-mono-num text-lg font-extrabold text-amber-300">{p.peak_rating}</div>
            </div>
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">W / L / D</div>
              <div className="font-mono-num text-sm font-extrabold text-[var(--pc-text)]">
                {p.wins} / {p.losses} / {p.draws}
              </div>
              <div className="text-[10px] text-emerald-400">{p.win_rate ?? 0}% win rate</div>
            </div>
            <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3.5 py-2">
              <div className="text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">Puzzles</div>
              <div className="font-mono-num text-sm font-extrabold text-[#22D3EE]">
                {data.puzzle_stats.puzzle_rating}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-amber-300">
                <Flame className="h-3 w-3" /> {data.puzzle_stats.daily_streak}d · {data.puzzle_stats.solved_count} solved
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rating History Chart + Mode Breakdown */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#8B5CF6]" />
              <h2 className="text-sm font-bold text-[var(--pc-text)]">Elo Rating History</h2>
            </div>
            <span className="text-[11px] text-[var(--pc-text-muted)]">
              {data.rating_history.length} ranked game{data.rating_history.length === 1 ? '' : 's'}
            </span>
          </div>
          <EloChart history={data.rating_history} currentElo={p.elo_rating} />
        </div>

        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="mb-3 flex items-center gap-2">
            <Swords className="h-4 w-4 text-[#22D3EE]" />
            <h2 className="text-sm font-bold text-[var(--pc-text)]">Performance by Mode</h2>
          </div>
          <div className="space-y-3">
            {(
              [
                { key: 'ranked', label: 'Ranked Arena', color: '#8B5CF6' },
                { key: 'quick', label: 'Quick Play', color: '#22D3EE' },
                { key: 'friend', label: 'Play with Friends', color: '#22C55E' },
              ] as const
            ).map((m) => {
              const st = data.mode_stats[m.key];
              return (
                <div key={m.key} className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 p-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-[var(--pc-text)]">{m.label}</span>
                    <span className="font-mono-num text-[var(--pc-text-muted)]">
                      {st.wins}W · {st.losses}L · {st.draws}D ({st.win_rate}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--pc-elevated)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${st.win_rate}%`, backgroundColor: m.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Achievements */}
      <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-bold text-[var(--pc-text)]">Achievements &amp; Progression</h2>
          </div>
          <span className="font-mono-num text-xs font-bold text-[#A78BFA]">
            {unlockedCount} / {data.achievements.length} Unlocked
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.achievements.map((a) => (
            <div
              key={a.code}
              className={`rounded-xl border p-3 transition ${
                a.unlocked
                  ? 'border-[#8B5CF6]/40 bg-[#8B5CF6]/10'
                  : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/40 opacity-55'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[var(--pc-text)]">{a.title}</span>
                {a.unlocked ? (
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Shield className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[var(--pc-text-muted)]">
                {a.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Filterable Match History with Replay Studio Launch */}
      <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-bold text-[var(--pc-text)]">Match History</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by mode"
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
            >
              <option value="">All Modes</option>
              <option value="ranked">Ranked Arena</option>
              <option value="quick">Quick Play</option>
              <option value="friend">Play with Friends</option>
            </select>
            <select
              aria-label="Filter by result"
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value)}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)]"
            >
              <option value="">All Results</option>
              <option value="win">Wins</option>
              <option value="loss">Losses</option>
              <option value="draw">Draws</option>
            </select>
          </div>
        </div>

        {data.recent_matches.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--pc-text-muted)]">
            No matches found for the selected filters.
          </p>
        ) : (
          <div className="space-y-2">
            {data.recent_matches.map((m) => {
              const won = m.winner_id === p.id;
              const isDraw = m.status === 'finished' && m.winner_id === null;
              const opponent = m.players[0].id === p.id ? m.players[1] : m.players[0];
              return (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase ${
                        m.status !== 'finished'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : won
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : isDraw
                              ? 'bg-slate-500/20 text-slate-300'
                              : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {m.status !== 'finished' ? 'Live' : won ? 'Win' : isDraw ? 'Draw' : 'Loss'}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-[var(--pc-text)]">
                        vs {opponent.display_name}
                      </div>
                      <div className="font-mono-num text-[11px] capitalize text-[var(--pc-text-muted)]">
                        {m.mode} · {m.board_size}×{m.board_size} · {m.ply} plies
                      </div>
                    </div>
                  </div>

                  {m.status === 'finished' && m.can_view_replay !== false && (
                    <button
                      type="button"
                      onClick={() => onOpenReplay(m.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6]/15 px-3 py-1.5 text-xs font-bold text-[#A78BFA] hover:bg-[#8B5CF6]/25"
                    >
                      <PlayCircle className="h-3.5 w-3.5" /> Replay &amp; Analyze
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
