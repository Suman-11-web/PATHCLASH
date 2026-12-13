import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Swords,
  Trophy,
  Users,
  WifiOff,
} from 'lucide-react';
import { api, type TournamentDetailDTO, type TournamentSummaryDTO } from '../services/api';
import { copyToClipboard } from '../services/debug';
import { useAuthStore } from '../stores/useAuthStore';
import { usePwaStore } from '../stores/usePwaStore';

interface TournamentsPageProps {
  onOpenMatch: (matchId: string) => void;
  onOpenReplay: (matchId: string) => void;
  onOpenProfile: (username: string) => void;
}

export const TournamentsPage: React.FC<TournamentsPageProps> = ({
  onOpenMatch,
  onOpenReplay,
  onOpenProfile,
}) => {
  const { token, profile, ensureSession } = useAuthStore();
  const isOnline = usePwaStore((s) => s.isOnline);

  const [tournaments, setTournaments] = useState<TournamentSummaryDTO[]>([]);
  const [seasons, setSeasons] = useState<string[]>(['Season 1 — 2026']);
  const [statusFilter, setStatusFilter] = useState<'all' | 'registration' | 'active' | 'finished'>('all');
  const [seasonFilter, setSeasonFilter] = useState<string>('');
  const [selected, setSelected] = useState<TournamentDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteInput, setInviteInput] = useState('');
  const [copied, setCopied] = useState(false);

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<'single_elimination' | 'round_robin'>('single_elimination');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [maxParticipants, setMaxParticipants] = useState(4);
  const [timeControlSec, setTimeControlSec] = useState(300);
  const [seasonLabel, setSeasonLabel] = useState('Season 1 — 2026');
  const [busy, setBusy] = useState(false);

  const fetchList = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.listTournaments({
        status: statusFilter === 'all' ? undefined : statusFilter,
        season: seasonFilter || undefined,
        token,
      });
      setTournaments(res.tournaments);
      if (res.seasons.length > 0) setSeasons(res.seasons);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load tournaments.');
    } finally {
      setLoading(false);
    }
  }, [isOnline, statusFilter, seasonFilter, token]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  const openDetail = async (id: string) => {
    setError(null);
    try {
      const res = await api.getTournament(id, token);
      setSelected(res.tournament);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to open tournament.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const activeToken = await ensureSession();
      if (!activeToken) throw new Error('Unable to start session.');
      const res = await api.createTournament(activeToken, {
        title: title.trim(),
        format,
        visibility,
        max_participants: maxParticipants,
        time_control_sec: timeControlSec,
        increment_sec: 3,
        season_label: seasonLabel,
      });
      setTitle('');
      setShowCreate(false);
      setSelected(res.tournament);
      void fetchList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create tournament.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const activeToken = await ensureSession();
      if (!activeToken) throw new Error('Unable to start session.');
      const res = await api.joinTournament(id, activeToken);
      setSelected(res.tournament);
      void fetchList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join tournament.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteInput.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const activeToken = await ensureSession();
      if (!activeToken) throw new Error('Unable to start session.');
      const res = await api.joinTournamentByCode(inviteInput.trim().toUpperCase(), activeToken);
      setInviteInput('');
      setSelected(res.tournament);
      void fetchList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid tournament code.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const activeToken = await ensureSession();
      if (!activeToken) throw new Error('Unable to start session.');
      const res = await api.startTournament(id, activeToken);
      setSelected(res.tournament);
      void fetchList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start tournament.');
    } finally {
      setBusy(false);
    }
  };

  const roundsGrouped = useMemo(() => {
    if (!selected) return [];
    const map = new Map<number, TournamentDetailDTO['matches']>();
    for (const m of selected.matches) {
      const list = map.get(m.round_number) ?? [];
      list.push(m);
      map.set(m.round_number, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [selected]);

  if (!isOnline) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-center space-y-2">
        <WifiOff className="mx-auto h-8 w-8 text-amber-400" />
        <h2 className="text-lg font-bold text-[var(--pc-text)]">Tournaments Require Internet</h2>
        <p className="text-sm text-[var(--pc-muted)]">
          You are currently offline. Live brackets and tournament registration will resume automatically once your connection returns. Offline vs-Computer, 2P/4P Local Play, and Cached Puzzles remain available!
        </p>
      </div>
    );
  }

  if (selected) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6 overflow-x-clip px-3.5 py-5 pb-floating-nav sm:px-6 lg:pb-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => setSelected(null)}
            className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pc-muted)] hover:text-[var(--pc-text)]"
          >
            <ArrowLeft className="h-4 w-4" />
            All Tournaments
          </button>
          <button
            onClick={() => void openDetail(selected.id)}
            className="flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-muted)] hover:text-[var(--pc-text)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Bracket
          </button>
        </div>

        {/* Tournament Header */}
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[#C4B5FD]">
                  Free Entry
                </span>
                <span className="rounded-full bg-[#22D3EE]/15 px-2.5 py-0.5 text-[#67E8F9] capitalize">
                  {selected.format.replace('_', ' ')}
                </span>
                <span className="rounded-full border border-[var(--pc-border)] px-2.5 py-0.5 text-[var(--pc-muted)]">
                  {selected.season_label}
                </span>
                {selected.visibility === 'private' && (
                  <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-amber-300">
                    <Lock className="h-3 w-3" /> Private
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-extrabold text-[var(--pc-text)]">{selected.title}</h1>
              <p className="mt-1 text-xs text-[var(--pc-muted)]">
                Host: {selected.host.display_name} · {selected.participants_count}/{selected.max_participants} players · {Math.round(selected.time_control_sec / 60)}+{selected.increment_sec} · {selected.walls_per_player} walls
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selected.invite_code && (
                <button
                  onClick={async () => {
                    const ok = await copyToClipboard(selected.invite_code || '');
                    if (ok) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs font-mono font-bold text-[var(--pc-text)]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-[#22D3EE]" />}
                  Code: {selected.invite_code}
                </button>
              )}

              {selected.status === 'registration' && !selected.is_joined && (
                <button
                  onClick={() => void handleJoin(selected.id)}
                  disabled={busy}
                  data-testid="tournament-join-btn"
                  className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white hover:bg-[#7C3AED] disabled:opacity-50"
                >
                  Register (Free)
                </button>
              )}

              {selected.status === 'registration' && selected.is_host && (
                <button
                  onClick={() => void handleStart(selected.id)}
                  disabled={busy || selected.participants_count < 2}
                  data-testid="tournament-start-btn"
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-[#090D19] hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Tournament
                </button>
              )}
            </div>
          </div>

          {selected.winner && (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
              <Crown className="h-5 w-5 text-amber-400 shrink-0" />
              <div className="text-sm font-bold text-amber-200">
                Champion: {selected.winner.display_name} ({selected.winner.elo_rating} Elo)
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
          {/* Bracket / Rounds */}
          <div className="min-w-0 space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)]">
              {selected.format === 'single_elimination' ? 'Elimination Bracket' : 'Round-Robin Pairings'}
            </h2>

            {roundsGrouped.length === 0 ? (
              <p className="text-xs text-[var(--pc-muted)] py-6 text-center">
                Matches will be automatically paired once the host starts the tournament.
              </p>
            ) : (
              <div className="space-y-5">
                {roundsGrouped.map(([roundNum, roundMatches]) => (
                  <div key={roundNum} className="space-y-2.5">
                    <div className="text-xs font-bold text-[#22D3EE]">Round {roundNum}</div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {roundMatches.map((tm) => {
                        const isMyMatch =
                          profile &&
                          (tm.player1?.username === profile.username ||
                            tm.player2?.username === profile.username);
                        return (
                          <div
                            key={tm.id}
                            className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] p-3.5 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span
                                className={`font-semibold ${
                                  tm.winner && tm.player1?.id === tm.winner.id
                                    ? 'text-emerald-400'
                                    : 'text-[var(--pc-text)]'
                                }`}
                              >
                                {tm.player1?.display_name ?? 'TBD'}
                              </span>
                              <span className="text-[10px] uppercase text-[var(--pc-muted)]">vs</span>
                              <span
                                className={`font-semibold ${
                                  tm.winner && tm.player2?.id === tm.winner.id
                                    ? 'text-emerald-400'
                                    : 'text-[var(--pc-text)]'
                                }`}
                              >
                                {tm.player2?.display_name ?? (tm.status === 'bye' ? 'BYE' : 'TBD')}
                              </span>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-[var(--pc-border)]">
                              <span className="text-[11px] capitalize text-[var(--pc-muted)]">{tm.status}</span>
                              {tm.game_match_id && tm.status === 'active' && (
                                <button
                                  onClick={() => onOpenMatch(tm.game_match_id!)}
                                  className="rounded-lg bg-[#8B5CF6] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#7C3AED]"
                                >
                                  {isMyMatch ? 'Play Match' : 'Spectate'}
                                </button>
                              )}
                              {tm.game_match_id && tm.status === 'finished' && (
                                <button
                                  onClick={() => onOpenReplay(tm.game_match_id!)}
                                  className="rounded-lg border border-[var(--pc-border)] px-2.5 py-1 text-[11px] font-semibold text-[#22D3EE]"
                                >
                                  Replay
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Standings */}
          <div className="min-w-0 space-y-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 sm:p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)]">
              Standings ({selected.participants.length})
            </h2>
            <div className="space-y-2">
              {selected.participants.map((p, idx) => (
                <button
                  key={p.profile.username}
                  onClick={() => onOpenProfile(p.profile.username)}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2.5 text-left hover:border-[#8B5CF6]/50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-xs font-mono font-bold text-[var(--pc-muted)]">#{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--pc-text)] truncate">
                        {p.profile.display_name}
                      </div>
                      <div className="text-[10px] text-[var(--pc-muted)]">
                        {p.wins}W · {p.draws}D · {p.losses}L {p.eliminated ? '· Eliminated' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs font-mono font-bold text-[#22D3EE]">{p.points} pts</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 overflow-x-clip px-3.5 py-5 pb-floating-nav sm:px-6 lg:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--pc-text)] flex items-center gap-2.5">
            <Trophy className="h-6 w-6 text-amber-400" />
            Free-Entry Tournaments
          </h1>
          <p className="mt-1 text-sm text-[var(--pc-muted)]">
            Compete in seasonal Single-Elimination brackets and Round-Robin leagues. 100% free entry, server-authoritative pairings.
          </p>
        </div>

        <button
          onClick={() => setShowCreate((v) => !v)}
          data-testid="toggle-create-tournament-btn"
          className="flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#7C3AED] shadow-lg shadow-[#8B5CF6]/20"
        >
          <Plus className="h-4 w-4" />
          Create Tournament
        </button>
      </div>

      {/* Create Tournament Form */}
      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-[#8B5CF6]/40 bg-[var(--pc-surface)] p-5 space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Tournament Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Weekend PathClash Open"
                required
                minLength={3}
                data-testid="tournament-title-input"
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as 'single_elimination' | 'round_robin')}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              >
                <option value="single_elimination">Single Elimination Bracket</option>
                <option value="round_robin">Round Robin League</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Visibility</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              >
                <option value="public">Public (Open Lobby)</option>
                <option value="private">Private (Invite Code Only)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Max Players</label>
              <select
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              >
                <option value={4}>4 Players</option>
                <option value={6}>6 Players</option>
                <option value={8}>8 Players</option>
                <option value={16}>16 Players</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Time Control</label>
              <select
                value={timeControlSec}
                onChange={(e) => setTimeControlSec(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              >
                <option value={180}>3 + 3 Blitz</option>
                <option value={300}>5 + 3 Rapid</option>
                <option value={600}>10 + 3 Classical</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[var(--pc-muted)]">Season</label>
              <input
                value={seasonLabel}
                onChange={(e) => setSeasonLabel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3 py-2 text-xs text-[var(--pc-text)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-[var(--pc-border)] px-4 py-2 text-xs font-semibold text-[var(--pc-muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              data-testid="submit-create-tournament-btn"
              className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
            >
              Create Free Tournament
            </button>
          </div>
        </form>
      )}

      {/* Filters & Private Code Join */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'registration', 'active', 'finished'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusFilter(tab)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === tab
                  ? 'bg-[#8B5CF6] text-white'
                  : 'border border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-muted)]'
              }`}
            >
              {tab === 'registration' ? 'Open' : tab}
            </button>
          ))}
          <select
            value={seasonFilter}
            onChange={(e) => setSeasonFilter(e.target.value)}
            className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-2.5 py-1.5 text-xs text-[var(--pc-text)]"
          >
            <option value="">All Seasons</option>
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
          <input
            value={inviteInput}
            onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
            placeholder="Private Invite Code"
            maxLength={8}
            className="w-40 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-mono text-[var(--pc-text)]"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl border border-[#22D3EE]/50 bg-[#22D3EE]/10 px-3 py-1.5 text-xs font-bold text-[#67E8F9]"
          >
            Join Code
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Tournament Cards */}
      {loading ? (
        <div className="py-12 text-center text-sm text-[var(--pc-muted)]">Loading tournaments...</div>
      ) : tournaments.length === 0 ? (
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-10 text-center space-y-2">
          <Swords className="mx-auto h-8 w-8 text-[var(--pc-muted)]" />
          <p className="text-sm font-semibold text-[var(--pc-text)]">No tournaments found yet</p>
          <p className="text-xs text-[var(--pc-muted)]">
            Create the first free-entry tournament to start a seasonal bracket or round-robin league.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tournaments.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 flex flex-col justify-between gap-4 hover:border-[#8B5CF6]/50 transition"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#22D3EE]">
                    {t.format.replace('_', ' ')} · {t.season_label}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      t.status === 'registration'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : t.status === 'active'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[var(--pc-text)]">{t.title}</h3>
                <div className="flex items-center gap-4 text-xs text-[var(--pc-muted)]">
                  <span className="flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {t.participants_count}/{t.max_participants}
                  </span>
                  <span>{Math.round(t.time_control_sec / 60)}+{t.increment_sec}</span>
                  <span>Host: {t.host.display_name}</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[var(--pc-border)]">
                {t.winner ? (
                  <span className="text-xs font-semibold text-amber-300 flex items-center gap-1">
                    <Crown className="h-3.5 w-3.5" /> {t.winner.display_name}
                  </span>
                ) : (
                  <span className="text-[11px] text-emerald-400 font-semibold">Free Entry</span>
                )}
                <button
                  onClick={() => void openDetail(t.id)}
                  className="rounded-xl bg-[var(--pc-surface-elevated)] border border-[var(--pc-border)] px-3.5 py-1.5 text-xs font-bold text-[var(--pc-text)] hover:border-[#8B5CF6]"
                >
                  Open Bracket
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
