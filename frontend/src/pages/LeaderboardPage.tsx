import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Crown,
  Flame,
  Puzzle,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { api, type LeaderboardEntryDTO, type LeaderboardMeDTO } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { usePwaStore } from '../stores/usePwaStore';
import { getRankTier } from '../utils/ranks';

interface LeaderboardPageProps {
  onSelectPlayer: (username: string) => void;
}

const PERIODS = [
  { id: 'global', label: 'Global' },
  { id: 'seasonal', label: 'Seasonal' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
] as const;

const MODES = [
  { id: 'all', label: 'All Modes', icon: Trophy },
  { id: 'ranked', label: 'Ranked PvP', icon: Swords },
  { id: 'bot_gauntlet', label: 'Bot Gauntlet', icon: Bot },
  { id: 'puzzles', label: 'Puzzles', icon: Puzzle },
] as const;

function FormDots({ form }: { form?: Array<'W' | 'L' | 'D'> }) {
  if (!form || form.length === 0) {
    return <span className="text-[10px] text-[var(--pc-text-muted)]">—</span>;
  }
  return (
    <div className="inline-flex items-center gap-1" title={`Recent form: ${form.join(' ')}`}>
      {form.slice(-5).map((res, idx) => (
        <span
          key={idx}
          className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-extrabold text-white ${
            res === 'W'
              ? 'bg-emerald-500'
              : res === 'L'
                ? 'bg-rose-500'
                : 'bg-slate-400'
          }`}
        >
          {res}
        </span>
      ))}
    </div>
  );
}

export const LeaderboardPage: React.FC<LeaderboardPageProps> = ({ onSelectPlayer }) => {
  const isOnline = usePwaStore((s) => s.isOnline);
  const token = useAuthStore((s) => s.token);
  const [period, setPeriod] = useState<'global' | 'seasonal' | 'weekly' | 'monthly'>('global');
  const [mode, setMode] = useState<'all' | 'ranked' | 'bot_gauntlet' | 'puzzles'>('all');
  const [query, setQuery] = useState('');
  const [seasonName, setSeasonName] = useState<string | null>(null);
  const [players, setPlayers] = useState<LeaderboardEntryDTO[]>([]);
  const [me, setMe] = useState<LeaderboardMeDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .leaderboard(period, query, mode, token)
        .then((res) => {
          if (!cancelled) {
            setPlayers(res.players);
            setSeasonName(res.season?.name ?? null);
            setMe(res.me ?? null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setPlayers([]);
            setMe(null);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [period, mode, query, token]);

  const podium = useMemo(() => {
    if (query.trim() || players.length === 0) return [];
    return players.slice(0, 3);
  }, [players, query]);

  const isPuzzlesMode = mode === 'puzzles';

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-5 pb-28 lg:py-7 lg:pb-10">
      {!isOnline && (
        <div
          data-testid="rankings-offline-banner"
          className="flex items-center gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-500" />
          You are offline. Ranked leaderboards require an internet connection to fetch live standings.
        </div>
      )}

      {/* Header + Period Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-500" />
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--pc-text)]">
              Ranked Leaderboards
            </h1>
            {seasonName && (
              <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                {seasonName}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
            Pro-Max ELO &amp; Season Clash RP across PvP Arena, Bot Gauntlet, and Tactical Puzzles.
          </p>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`leaderboard-tab-${p.id}`}
              onClick={() => setPeriod(p.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                period === p.id
                  ? 'bg-[#8B5CF6] text-white shadow-sm'
                  : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Mode Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`leaderboard-mode-${m.id}`}
                onClick={() => setMode(m.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[#7C3AED] dark:text-[#C4B5FD]'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pc-text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search competitors…"
            className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2 pr-3 pl-9 text-xs text-[var(--pc-text)] placeholder:text-[var(--pc-text-muted)] focus:border-[#8B5CF6] focus:outline-none"
          />
        </div>
      </div>

      {/* Sticky "Your Rank" Summary Bar (Registered Authenticated Player) */}
      {me && (
        <div
          data-testid="your-rank-bar"
          onClick={() => onSelectPlayer(me.username)}
          className="cursor-pointer rounded-2xl border border-[#8B5CF6]/35 bg-gradient-to-r from-[#8B5CF6]/12 via-[var(--pc-surface)] to-[#22D3EE]/10 p-4 shadow-sm transition hover:border-[#8B5CF6]/60"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B5CF6] font-mono-num text-sm font-black text-white shadow-md shadow-[#8B5CF6]/25">
                #{me.rank}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-extrabold text-[var(--pc-text)]">
                    {me.display_name}
                  </span>
                  <span className="rounded-md bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
                    YOU
                  </span>
                  {(me.current_streak ?? 0) >= 3 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-300">
                      <Flame className="h-3 w-3" /> {me.current_streak}W
                    </span>
                  )}
                  {(me.demotion_shield_games ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                      <Shield className="h-3 w-3" /> {me.demotion_shield_games} Shield
                    </span>
                  )}
                  {me.placement_remaining > 0 && (
                    <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
                      Placement: {5 - me.placement_remaining}/5
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--pc-text-muted)]">
                  {me.elo_rating} ELO · Peak {me.peak_rating} ·{' '}
                  <span className="font-semibold text-fuchsia-600 dark:text-fuchsia-300">
                    {me.clash_rp ?? 0} Clash RP
                  </span>
                </div>
              </div>
            </div>

            <div className="w-full sm:w-56">
              <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-[var(--pc-text-muted)]">
                <span>{getRankTier(me.elo_rating).emblem} {getRankTier(me.elo_rating).label}</span>
                <span>
                  {me.next_division ? `${me.pts_to_next} pts to ${me.next_division}` : 'Max Tier'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--pc-border)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] via-[#22D3EE] to-emerald-400 transition-all duration-500"
                  style={{ width: `${Math.max(4, me.progress_pct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Top-3 Podium Cards */}
      {!loading && podium.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="leaderboard-podium">
          {podium.map((pl, idx) => {
            const tier = getRankTier(pl.elo_rating);
            const medalStyles =
              idx === 0
                ? 'border-amber-400/50 bg-gradient-to-b from-amber-500/15 via-[var(--pc-surface)] to-[var(--pc-surface)] shadow-md shadow-amber-500/10'
                : idx === 1
                  ? 'border-slate-400/45 bg-gradient-to-b from-slate-400/12 via-[var(--pc-surface)] to-[var(--pc-surface)]'
                  : 'border-orange-500/40 bg-gradient-to-b from-orange-500/12 via-[var(--pc-surface)] to-[var(--pc-surface)]';
            const badgeColor =
              idx === 0 ? 'text-amber-500' : idx === 1 ? 'text-slate-400' : 'text-orange-500';
            return (
              <div
                key={pl.username}
                onClick={() => onSelectPlayer(pl.username)}
                className={`cursor-pointer rounded-2xl border p-4 transition hover:-translate-y-0.5 ${medalStyles}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`inline-flex items-center gap-1 font-mono-num text-sm font-black ${badgeColor}`}>
                    {idx === 0 && <Crown className="h-4 w-4 text-amber-500" />}#{pl.rank}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${tier.bgClass} ${tier.borderClass} ${tier.textClass}`}
                  >
                    <span>{tier.emblem}</span>
                    <span>{tier.label}</span>
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white shadow"
                    style={{ backgroundColor: pl.avatar_color }}
                  >
                    {pl.display_name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 truncate text-sm font-extrabold text-[var(--pc-text)]">
                      <span className="truncate">{pl.display_name}</span>
                      {(pl.current_streak ?? 0) >= 3 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-500">
                          <Flame className="h-3 w-3" /> {pl.current_streak}
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                      {pl.wins}W-{pl.losses}L-{pl.draws}D · {pl.win_rate ?? 0}%
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-end justify-between border-t border-[var(--pc-border)] pt-2.5">
                  <div>
                    <div className="font-mono-num text-lg font-black text-[#7C3AED] dark:text-[#A78BFA]">
                      {isPuzzlesMode ? `${pl.puzzle_rating ?? 1200} PR` : `${pl.elo_rating} pts`}
                    </div>
                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-fuchsia-600 dark:text-fuchsia-300">
                      <Sparkles className="h-3 w-3" /> {pl.clash_rp ?? 0} Clash RP
                    </div>
                  </div>
                  <FormDots form={pl.recent_form} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Rich Standings Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" data-testid="rankings-table">
            <thead>
              <tr className="border-b border-[var(--pc-border)] bg-[var(--pc-bg)]/60 text-[10px] uppercase tracking-wider text-[var(--pc-text-muted)]">
                <th className="px-3 py-3 sm:px-4">Rank</th>
                <th className="px-3 py-3 sm:px-4">Player</th>
                <th className="px-3 py-3 sm:px-4">Division</th>
                <th className="px-3 py-3 text-right sm:px-4">{isPuzzlesMode ? 'Puzzle Rtg' : 'ELO Pts'}</th>
                <th className="hidden px-3 py-3 text-right md:table-cell">Clash RP</th>
                {period !== 'global' && !isPuzzlesMode && (
                  <th className="px-3 py-3 text-right sm:px-4">Period Δ</th>
                )}
                <th className="hidden px-3 py-3 text-center sm:table-cell">Form</th>
                <th className="px-3 py-3 text-right sm:px-4">Record</th>
                <th className="px-3 py-3 text-right sm:px-4">Win %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pc-border)]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[var(--pc-text-muted)]">
                    Loading standings…
                  </td>
                </tr>
              ) : players.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-[var(--pc-text-muted)]">
                    No competitors found for this filter yet. Finish any PvP match or PathBot Gauntlet game to climb!
                  </td>
                </tr>
              ) : (
                players.map((pl) => {
                  const tier = getRankTier(pl.elo_rating);
                  const isMe = me?.username === pl.username;
                  return (
                    <tr
                      key={pl.username}
                      onClick={() => onSelectPlayer(pl.username)}
                      className={`cursor-pointer transition hover:bg-[var(--pc-elevated)]/60 ${
                        isMe ? 'bg-[#8B5CF6]/8' : ''
                      }`}
                    >
                      <td className="px-3 py-3 font-mono-num font-extrabold text-[var(--pc-text)] sm:px-4">
                        <div className="inline-flex items-center gap-1">
                          {pl.rank === 1 && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                          <span>#{pl.rank}</span>
                          {pl.rank_delta ? (
                            pl.rank_delta > 0 ? (
                              <span className="inline-flex items-center text-[10px] font-bold text-emerald-500">
                                <ArrowUp className="h-2.5 w-2.5" />
                                {pl.rank_delta}
                              </span>
                            ) : (
                              <span className="inline-flex items-center text-[10px] font-bold text-rose-500">
                                <ArrowDown className="h-2.5 w-2.5" />
                                {Math.abs(pl.rank_delta)}
                              </span>
                            )
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: pl.avatar_color }}
                          >
                            {pl.display_name.slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-[var(--pc-text)]">
                              <span className="truncate">{pl.display_name}</span>
                              {(pl.current_streak ?? 0) >= 3 && (
                                <span
                                  title={`${pl.current_streak}-win hot streak`}
                                  className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-600 dark:text-amber-300"
                                >
                                  <Flame className="h-2.5 w-2.5" />
                                  {pl.current_streak}W
                                </span>
                              )}
                            </div>
                            <div className="font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                              Peak {pl.peak_rating}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${tier.bgClass} ${tier.borderClass} ${tier.textClass}`}
                        >
                          <span>{tier.emblem}</span>
                          <span>{tier.label}</span>
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num font-extrabold text-[#7C3AED] dark:text-[#A78BFA] sm:px-4">
                        {isPuzzlesMode ? `${pl.puzzle_rating ?? 1200} PR` : `${pl.elo_rating} pts`}
                      </td>
                      <td className="hidden px-3 py-3 text-right font-mono-num font-bold text-fuchsia-600 dark:text-fuchsia-300 md:table-cell">
                        {period !== 'global' && pl.period_rp !== undefined
                          ? `+${pl.period_rp} RP`
                          : `${pl.clash_rp ?? 0} RP`}
                      </td>
                      {period !== 'global' && !isPuzzlesMode && (
                        <td
                          className={`px-3 py-3 text-right font-mono-num font-bold sm:px-4 ${
                            (pl.period_delta ?? 0) >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {(pl.period_delta ?? 0) >= 0 ? `+${pl.period_delta ?? 0}` : pl.period_delta}
                        </td>
                      )}
                      <td className="hidden px-3 py-3 text-center sm:table-cell">
                        <FormDots form={pl.recent_form} />
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num text-[var(--pc-text-muted)] sm:px-4">
                        {isPuzzlesMode
                          ? `${pl.puzzles_solved ?? 0} solved`
                          : `${pl.wins}W-${pl.losses}L-${pl.draws}D`}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-num font-bold text-emerald-500 sm:px-4">
                        {pl.win_rate ?? 0}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
