import React, { useEffect, useState } from 'react';
import { Crown, Search, Trophy, WifiOff } from 'lucide-react';
import { api, type LeaderboardEntryDTO } from '../services/api';
import { usePwaStore } from '../stores/usePwaStore';

interface LeaderboardPageProps {
  onSelectPlayer: (username: string) => void;
}

const PERIODS = [
  { id: 'global', label: 'Global' },
  { id: 'seasonal', label: 'Seasonal' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
] as const;

export const LeaderboardPage: React.FC<LeaderboardPageProps> = ({ onSelectPlayer }) => {
  const isOnline = usePwaStore((s) => s.isOnline);
  const [period, setPeriod] = useState<'global' | 'seasonal' | 'weekly' | 'monthly'>('global');
  const [query, setQuery] = useState('');
  const [seasonName, setSeasonName] = useState<string | null>(null);
  const [players, setPlayers] = useState<LeaderboardEntryDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .leaderboard(period, query)
        .then((res) => {
          if (!cancelled) {
            setPlayers(res.players);
            setSeasonName(res.season?.name ?? null);
          }
        })
        .catch(() => {
          if (!cancelled) setPlayers([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [period, query]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-5 pb-24 lg:py-7 lg:pb-8">
      {!isOnline && (
        <div
          data-testid="rankings-offline-banner"
          className="flex items-center gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-xs font-semibold text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" />
          You are offline. Ranked leaderboards require an internet connection to fetch live standings.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-400" />
            <h1 className="text-xl font-extrabold tracking-tight text-[var(--pc-text)]">
              Ranked Leaderboards
            </h1>
            {period === 'seasonal' && seasonName && (
              <span className="rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#C4B5FD]">
                {seasonName}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
            Live database-driven standings across registered PathClash competitors.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`leaderboard-tab-${p.id}`}
              onClick={() => setPeriod(p.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                period === p.id
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Player Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--pc-text-muted)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search registered players by username or display name…"
          className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] py-2.5 pr-4 pl-10 text-xs text-[var(--pc-text)] placeholder:text-[var(--pc-text-muted)] focus:border-[#8B5CF6] focus:outline-none"
        />
      </div>

      {/* Standings Table */}
      <div className="overflow-hidden rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--pc-border)] bg-[var(--pc-bg)]/60 text-[11px] uppercase tracking-wider text-[var(--pc-text-muted)]">
                <th className="px-4 py-3">Rank</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Division</th>
                <th className="px-4 py-3 text-right">Elo</th>
                {period !== 'global' && <th className="px-4 py-3 text-right">Period Δ</th>}
                <th className="px-4 py-3 text-right">Record</th>
                <th className="px-4 py-3 text-right">Win %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pc-border)]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[var(--pc-text-muted)]">
                    Loading standings…
                  </td>
                </tr>
              ) : players.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-[var(--pc-text-muted)]">
                    No ranked players found for this period yet. Complete a Ranked Arena match to appear on the board!
                  </td>
                </tr>
              ) : (
                players.map((pl) => {
                  const div = pl.division ?? { id: 'silver', label: 'Silver', color: '#94A3B8' };
                  return (
                    <tr
                      key={pl.username}
                      onClick={() => onSelectPlayer(pl.username)}
                      className="cursor-pointer transition hover:bg-[var(--pc-elevated)]/60"
                    >
                      <td className="px-4 py-3 font-mono-num font-extrabold text-[var(--pc-text)]">
                        <span className="inline-flex items-center gap-1">
                          {pl.rank === 1 && <Crown className="h-3.5 w-3.5 text-amber-400" />}#{pl.rank}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                            style={{ backgroundColor: pl.avatar_color }}
                          >
                            {pl.display_name.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <div className="font-bold text-[var(--pc-text)]">{pl.display_name}</div>
                            <div className="text-[10px] text-[var(--pc-text-muted)]">@{pl.username}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="rounded-full border px-2 py-0.5 text-[10px] font-extrabold"
                          style={{
                            borderColor: `${div.color}55`,
                            backgroundColor: `${div.color}18`,
                            color: div.color,
                          }}
                        >
                          {div.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-extrabold text-[#A78BFA]">
                        {pl.elo_rating}
                      </td>
                      {period !== 'global' && (
                        <td
                          className={`px-4 py-3 text-right font-mono-num font-bold ${
                            (pl.period_delta ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {(pl.period_delta ?? 0) >= 0 ? `+${pl.period_delta ?? 0}` : pl.period_delta}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono-num text-[var(--pc-text-muted)]">
                        {pl.wins}W-{pl.losses}L-{pl.draws}D
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold text-emerald-400">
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
