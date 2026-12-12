import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  CheckCircle2,
  Database,
  Flag,
  Megaphone,
  PauseCircle,
  Puzzle,
  RefreshCw,
  ScrollText,
  Shield,
  Sliders,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';

type AdminTab =
  | 'overview'
  | 'users'
  | 'matches'
  | 'reports'
  | 'puzzles'
  | 'announcements'
  | 'config'
  | 'audit';

interface AdminDashboardPageProps {
  onOpenReplay: (matchId: string) => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({ onOpenReplay }) => {
  const { token, profile } = useAuthStore();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userTypeFilter, setUserTypeFilter] = useState('all');

  const [roomsData, setRoomsData] = useState<{ rooms: any[]; matches: any[]; queues: any[] }>({
    rooms: [],
    matches: [],
    queues: [],
  });
  const [reports, setReports] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [seasonsData, setSeasonsData] = useState<{ seasons: any[]; achievements: any[] }>({
    seasons: [],
    achievements: [],
  });
  const [puzzles, setPuzzles] = useState<any[]>([]);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Form states
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'event' | 'warning'>('info');

  const [seasonCode, setSeasonCode] = useState('');
  const [seasonName, setSeasonName] = useState('');

  const [puzSlug, setPuzSlug] = useState('');
  const [puzTitle, setPuzTitle] = useState('');
  const [puzDiff, setPuzDiff] = useState('beginner');
  const [puzMoveRow, setPuzMoveRow] = useState(7);
  const [puzMoveCol, setPuzMoveCol] = useState(4);

  const [maintMessage, setMaintMessage] = useState('');

  const isAdmin = Boolean(profile?.is_staff || profile?.is_superuser);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const loadTab = useCallback(
    async (targetTab: AdminTab) => {
      if (!token || !isAdmin) return;
      setLoading(true);
      setError(null);
      try {
        if (targetTab === 'overview' || targetTab === 'config') {
          const ov = await api.adminOverview(token);
          setOverview(ov);
          setMaintMessage(ov.config?.maintenance_message || '');
        }
        if (targetTab === 'users') {
          const res = await api.adminUsers(token, { q: userSearch, type: userTypeFilter });
          setUsers(res.users);
        } else if (targetTab === 'matches') {
          const [mr, tr] = await Promise.all([
            api.adminMatchesAndRooms(token),
            api.adminTournaments(token),
          ]);
          setRoomsData(mr);
          setTournaments(tr.tournaments);
        } else if (targetTab === 'reports') {
          const res = await api.adminReports(token);
          setReports(res.reports);
        } else if (targetTab === 'puzzles') {
          const [pz, sn] = await Promise.all([api.adminPuzzles(token), api.adminSeasons(token)]);
          setPuzzles(pz.puzzles);
          setSeasonsData(sn);
        } else if (targetTab === 'announcements') {
          const res = await api.adminAnnouncements(token);
          setAnnouncements(res.announcements);
        } else if (targetTab === 'audit') {
          const res = await api.adminAuditLogs(token);
          setAuditLogs(res.logs);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin data.');
      } finally {
        setLoading(false);
      }
    },
    [token, isAdmin, userSearch, userTypeFilter]
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-3xl border border-red-500/30 bg-[var(--pc-surface)] p-8">
          <Shield className="mx-auto mb-3 h-10 w-10 text-red-400" />
          <h1 className="text-xl font-black text-[var(--pc-text)]">Administrator Access Required</h1>
          <p className="mt-2 text-sm text-[var(--pc-text-muted)]">
            This console is restricted to verified PathClash administrators. All administrative endpoints enforce server-side staff permissions.
          </p>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview & Health', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'users', label: 'Users & Guests', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'matches', label: 'Matches & Queues', icon: <Swords className="h-3.5 w-3.5" /> },
    { id: 'reports', label: 'Reports & Fair-Play', icon: <Flag className="h-3.5 w-3.5" /> },
    { id: 'puzzles', label: 'Puzzles & Seasons', icon: <Puzzle className="h-3.5 w-3.5" /> },
    { id: 'announcements', label: 'Announcements', icon: <Megaphone className="h-3.5 w-3.5" /> },
    { id: 'config', label: 'Config & Maintenance', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'audit', label: 'Audit Logs', icon: <ScrollText className="h-3.5 w-3.5" /> },
  ];

  const handleModerate = async (userId: number, payload: Record<string, unknown>, label: string) => {
    if (!token) return;
    try {
      await api.adminModerateUser(token, userId, payload);
      flash(label);
      void loadTab('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Moderation failed.');
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !annTitle.trim() || !annBody.trim()) return;
    try {
      await api.adminCreateAnnouncement(token, { title: annTitle, body: annBody, severity: annSeverity });
      setAnnTitle('');
      setAnnBody('');
      flash('Announcement published.');
      void loadTab('announcements');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish announcement.');
    }
  };

  const handleCreatePuzzle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !puzSlug.trim() || !puzTitle.trim()) return;
    try {
      await api.adminCreatePuzzle(token, {
        slug: puzSlug.trim(),
        title: puzTitle.trim(),
        difficulty: puzDiff,
        solution_moves: [{ type: 'pawn', to: { row: puzMoveRow, col: puzMoveCol } }],
      });
      setPuzSlug('');
      setPuzTitle('');
      flash('Engine-validated puzzle created!');
      void loadTab('puzzles');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Puzzle rejected by engine.');
    }
  };

  const handleCreateSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !seasonCode.trim() || !seasonName.trim()) return;
    try {
      await api.adminCreateSeason(token, { code: seasonCode.trim(), name: seasonName.trim(), is_active: true });
      setSeasonCode('');
      setSeasonName('');
      flash('Active season updated.');
      void loadTab('puzzles');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save season.');
    }
  };

  const handleUpdateConfig = async (patch: Record<string, unknown>, label: string) => {
    if (!token) return;
    try {
      const res = await api.adminUpdateConfig(token, patch);
      setOverview((prev: any) => (prev ? { ...prev, config: res.config } : prev));
      flash(label);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Config update failed.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-24 lg:px-8 lg:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#C4B5FD]">
            <Shield className="h-3.5 w-3.5" /> Super Admin Console
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-[var(--pc-text)] sm:text-3xl">
            Platform Operations & Moderation
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadTab(tab)}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3.5 py-2 text-xs font-bold text-[var(--pc-text)] hover:border-[#8B5CF6]/60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {toast}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-xs font-semibold text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--pc-border)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`admin-tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === t.id
                ? 'bg-[#8B5CF6] text-white'
                : 'border border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW TAB */}
      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Registered Users', overview.counts.registered_users, 'text-[#A78BFA]'],
              ['Guest Sessions', overview.counts.guest_accounts, 'text-[#22D3EE]'],
              ['Online Now', overview.counts.online_players, 'text-emerald-400'],
              ['Ongoing Matches', overview.counts.ongoing_matches, 'text-amber-300'],
              ['Completed Matches', overview.counts.completed_matches, 'text-[var(--pc-text)]'],
              ['Active Rooms / Queue', `${overview.counts.active_rooms} / ${overview.counts.matchmaking_queue}`, 'text-[#22D3EE]'],
              ['Open Reports', overview.counts.open_reports, overview.counts.open_reports > 0 ? 'text-red-400' : 'text-emerald-400'],
              ['Tournaments / Puzzles', `${overview.counts.tournaments_total} / ${overview.counts.puzzles_total}`, 'text-[#A78BFA]'],
            ].map(([label, val, cls]) => (
              <div key={String(label)} className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4">
                <div className="text-[11px] font-semibold text-[var(--pc-text-muted)]">{label}</div>
                <div className={`font-mono-num mt-1 text-2xl font-black ${cls}`}>{val}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
                <Database className="h-4 w-4 text-[#22D3EE]" /> System Health & Database
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[var(--pc-text-muted)]">Platform Status</dt>
                  <dd className="mt-0.5 font-bold uppercase text-emerald-400">{overview.health.status}</dd>
                </div>
                <div>
                  <dt className="text-[var(--pc-text-muted)]">Database Engine</dt>
                  <dd className="mt-0.5 font-mono-num font-bold text-[var(--pc-text)]">
                    {overview.health.db_engine} ({overview.health.sqlite_journal_mode})
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--pc-text-muted)]">SQLite Size</dt>
                  <dd className="mt-0.5 font-mono-num font-bold text-[var(--pc-text)]">{overview.health.db_size_kb} KB</dd>
                </div>
                <div>
                  <dt className="text-[var(--pc-text-muted)]">Active Season</dt>
                  <dd className="mt-0.5 font-bold text-[#A78BFA]">
                    {overview.active_season ? overview.active_season.name : 'None configured'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
                <Activity className="h-4 w-4 text-[#8B5CF6]" /> API Performance (Last 24h)
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                <div className="rounded-xl bg-[var(--pc-bg)]/60 p-2.5">
                  <div className="text-[var(--pc-text-muted)]">Requests</div>
                  <div className="font-mono-num mt-0.5 text-base font-black">{overview.api_metrics_24h.total_requests}</div>
                </div>
                <div className="rounded-xl bg-[var(--pc-bg)]/60 p-2.5">
                  <div className="text-[var(--pc-text-muted)]">Avg ms</div>
                  <div className="font-mono-num mt-0.5 text-base font-black text-[#22D3EE]">
                    {overview.api_metrics_24h.avg_latency_ms}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--pc-bg)]/60 p-2.5">
                  <div className="text-[var(--pc-text-muted)]">4xx</div>
                  <div className="font-mono-num mt-0.5 text-base font-black text-amber-300">{overview.api_metrics_24h.errors_4xx}</div>
                </div>
                <div className="rounded-xl bg-[var(--pc-bg)]/60 p-2.5">
                  <div className="text-[var(--pc-text-muted)]">5xx</div>
                  <div className="font-mono-num mt-0.5 text-base font-black text-red-400">{overview.api_metrics_24h.errors_5xx}</div>
                </div>
              </div>
              {overview.api_metrics_24h.top_endpoints?.length > 0 && (
                <div className="mt-3 space-y-1 text-[11px]">
                  {overview.api_metrics_24h.top_endpoints.slice(0, 5).map((ep: any) => (
                    <div key={ep.path_group} className="flex items-center justify-between rounded-lg bg-[var(--pc-bg)]/40 px-2.5 py-1.5">
                      <span className="font-mono-num text-[var(--pc-text)]">{ep.path_group}</span>
                      <span className="font-mono-num text-[var(--pc-text-muted)]">
                        {ep.requests} req · {ep.avg_ms} ms
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search username or display name..."
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2 text-xs text-[var(--pc-text)]"
            />
            <select
              value={userTypeFilter}
              onChange={(e) => setUserTypeFilter(e.target.value)}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2 text-xs text-[var(--pc-text)]"
            >
              <option value="all">All Accounts</option>
              <option value="registered">Registered Only</option>
              <option value="guest">Guests Only</option>
              <option value="suspended">Suspended</option>
            </select>
            <button
              type="button"
              onClick={() => void loadTab('users')}
              className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white"
            >
              Filter
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--pc-border)] text-[11px] uppercase text-[var(--pc-text-muted)]">
                <tr>
                  <th className="px-4 py-3">Player</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Elo</th>
                  <th className="px-4 py-3">W-L-D</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pc-border)]">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-bold text-[var(--pc-text)]">
                      {u.display_name} <span className="font-normal text-[var(--pc-text-muted)]">@{u.username}</span>
                    </td>
                    <td className="px-4 py-3">
                      {u.is_superuser ? 'Superuser' : u.is_staff ? 'Staff' : u.is_guest ? 'Guest' : 'Registered'}
                    </td>
                    <td className="font-mono-num px-4 py-3">{u.elo_rating}</td>
                    <td className="font-mono-num px-4 py-3">
                      {u.wins}-{u.losses}-{u.draws}
                    </td>
                    <td className="px-4 py-3">
                      {u.is_suspended ? (
                        <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
                          Suspended
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {!u.is_superuser && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerate(
                                u.id,
                                u.is_suspended
                                  ? { action: 'unsuspend' }
                                  : { action: 'suspend', reason: 'Admin moderation' },
                                u.is_suspended ? `Unsuspended ${u.username}` : `Suspended ${u.username}`
                              )
                            }
                            className="rounded-lg border border-[var(--pc-border)] px-2.5 py-1 text-[11px] font-bold hover:border-amber-400"
                          >
                            {u.is_suspended ? 'Unsuspend' : 'Suspend'}
                          </button>
                        )}
                        {u.is_guest && (
                          <button
                            type="button"
                            onClick={() => void handleModerate(u.id, { action: 'delete_guest' }, `Purged ${u.username}`)}
                            className="rounded-lg border border-red-500/40 px-2.5 py-1 text-[11px] font-bold text-red-300"
                          >
                            Purge
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MATCHES, ROOMS & TOURNAMENTS TAB */}
      {tab === 'matches' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            <h2 className="text-sm font-bold">Recent & Ongoing Matches ({roomsData.matches.length})</h2>
            <div className="mt-3 space-y-2">
              {roomsData.matches.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-[var(--pc-text)]">{m.players.join(' vs ')}</span>
                    <span className="ml-2 text-[var(--pc-text-muted)]">
                      {m.mode} · {m.player_count}P · {m.ply} plies · {m.status}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {m.status === 'finished' && (
                      <button
                        type="button"
                        onClick={() => onOpenReplay(m.id)}
                        className="rounded-lg bg-[#8B5CF6]/20 px-2.5 py-1 text-[11px] font-bold text-[#C4B5FD]"
                      >
                        Replay
                      </button>
                    )}
                    {m.status === 'playing' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          await api.adminTerminateMatch(token, m.id);
                          flash('Match terminated.');
                          void loadTab('matches');
                        }}
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-300"
                      >
                        Terminate
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
              <h2 className="text-sm font-bold">Active Rooms ({roomsData.rooms.length}) & Queues ({roomsData.queues.length})</h2>
              <div className="mt-3 space-y-1.5 text-xs">
                {roomsData.rooms.slice(0, 8).map((r) => (
                  <div key={r.id} className="flex justify-between rounded-lg bg-[var(--pc-bg)]/50 px-3 py-2">
                    <span className="font-mono-num font-bold">{r.code}</span>
                    <span className="text-[var(--pc-text-muted)]">
                      {r.mode} · {r.participants_count}/{r.player_count} · {r.status}
                    </span>
                  </div>
                ))}
                {roomsData.rooms.length === 0 && <p className="text-[var(--pc-text-muted)]">No rooms found.</p>}
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Award className="h-4 w-4 text-amber-300" /> Tournaments ({tournaments.length})
              </h2>
              <div className="mt-3 space-y-1.5 text-xs">
                {tournaments.slice(0, 8).map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded-lg bg-[var(--pc-bg)]/50 px-3 py-2">
                    <div>
                      <div className="font-bold">{t.title}</div>
                      <div className="text-[11px] text-[var(--pc-text-muted)]">
                        {t.format} · {t.participants_count}/{t.max_participants} · {t.status}
                      </div>
                    </div>
                    {t.status !== 'finished' && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!token) return;
                          await api.adminCloseTournament(token, t.id);
                          flash('Tournament closed.');
                          void loadTab('matches');
                        }}
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-[11px] font-bold text-red-300"
                      >
                        Close
                      </button>
                    )}
                  </div>
                ))}
                {tournaments.length === 0 && <p className="text-[var(--pc-text-muted)]">No tournaments yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REPORTS TAB */}
      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 && (
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6 text-center text-xs text-[var(--pc-text-muted)]">
              No player reports filed.
            </div>
          )}
          {reports.map((r) => (
            <div key={r.id} className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-red-300">@{r.reported_player}</span>
                  <span className="text-[var(--pc-text-muted)]"> reported by @{r.reporter} · </span>
                  <span className="rounded-full bg-[var(--pc-elevated)] px-2 py-0.5 font-semibold">{r.category}</span>
                </div>
                <span className="font-bold uppercase text-amber-300">{r.status}</span>
              </div>
              {r.details && <p className="mt-2 text-[var(--pc-text-muted)]">{r.details}</p>}
              {r.status === 'open' && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!token) return;
                      await api.adminResolveReport(token, r.id, { status: 'resolved', resolution_note: 'Reviewed & resolved' });
                      flash(`Resolved report #${r.id}`);
                      void loadTab('reports');
                    }}
                    className="rounded-lg bg-emerald-500/20 px-3 py-1.5 font-bold text-emerald-300"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!token) return;
                      await api.adminResolveReport(token, r.id, {
                        status: 'resolved',
                        resolution_note: 'Confirmed violation',
                        suspend_player: true,
                      });
                      flash(`Resolved report #${r.id} & suspended @${r.reported_player}`);
                      void loadTab('reports');
                    }}
                    className="rounded-lg bg-red-500/20 px-3 py-1.5 font-bold text-red-300"
                  >
                    Resolve & Suspend
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!token) return;
                      await api.adminResolveReport(token, r.id, { status: 'dismissed', resolution_note: 'No violation' });
                      flash(`Dismissed report #${r.id}`);
                      void loadTab('reports');
                    }}
                    className="rounded-lg border border-[var(--pc-border)] px-3 py-1.5 font-bold text-[var(--pc-text-muted)]"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* PUZZLES & SEASONS TAB */}
      {tab === 'puzzles' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={handleCreatePuzzle} className="space-y-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            <h2 className="text-sm font-bold">Create Engine-Validated Tactical Puzzle</h2>
            <input
              type="text"
              placeholder="Slug (e.g. center-push-1)"
              value={puzSlug}
              onChange={(e) => setPuzSlug(e.target.value)}
              required
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Puzzle title"
              value={puzTitle}
              onChange={(e) => setPuzTitle(e.target.value)}
              required
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={puzDiff}
                onChange={(e) => setPuzDiff(e.target.value)}
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-2.5 py-2 text-xs"
              >
                <option value="beginner">Beginner</option>
                <option value="casual">Casual</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
                <option value="expert">Expert</option>
              </select>
              <input
                type="number"
                min={0}
                max={8}
                value={puzMoveRow}
                onChange={(e) => setPuzMoveRow(Number(e.target.value))}
                placeholder="Target Row"
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-2.5 py-2 text-xs"
              />
              <input
                type="number"
                min={0}
                max={8}
                value={puzMoveCol}
                onChange={(e) => setPuzMoveCol(Number(e.target.value))}
                placeholder="Target Col"
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-2.5 py-2 text-xs"
              />
            </div>
            <button type="submit" className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white">
              Validate with Engine & Save
            </button>
            <div className="pt-2 text-[11px] text-[var(--pc-text-muted)]">
              Total curated puzzles in DB: <strong className="text-[var(--pc-text)]">{puzzles.length}</strong>
            </div>
          </form>

          <form onSubmit={handleCreateSeason} className="space-y-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            <h2 className="text-sm font-bold">Seasons & Achievements</h2>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Code (e.g. s1-2026)"
                value={seasonCode}
                onChange={(e) => setSeasonCode(e.target.value)}
                required
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Season Name"
                value={seasonName}
                onChange={(e) => setSeasonName(e.target.value)}
                required
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="rounded-xl bg-[#22D3EE] px-4 py-2 text-xs font-bold text-[#090D19]">
              Launch / Activate Season
            </button>
            <div className="space-y-1 pt-2 text-xs">
              {seasonsData.seasons.map((s) => (
                <div key={s.id} className="flex justify-between rounded-lg bg-[var(--pc-bg)]/50 px-3 py-1.5">
                  <span className="font-bold">{s.name}</span>
                  <span className={s.is_active ? 'font-bold text-emerald-400' : 'text-[var(--pc-text-muted)]'}>
                    {s.is_active ? 'ACTIVE' : s.code}
                  </span>
                </div>
              ))}
              <div className="pt-2 text-[11px] text-[var(--pc-text-muted)]">
                Achievements cataloged: <strong className="text-[var(--pc-text)]">{seasonsData.achievements.length}</strong>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ANNOUNCEMENTS TAB */}
      {tab === 'announcements' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={handleCreateAnnouncement} className="space-y-3 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            <h2 className="text-sm font-bold">Publish Global Announcement</h2>
            <input
              type="text"
              placeholder="Headline"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              required
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
            />
            <textarea
              placeholder="Announcement body..."
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              rows={3}
              required
              className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
            />
            <select
              value={annSeverity}
              onChange={(e) => setAnnSeverity(e.target.value as 'info' | 'event' | 'warning')}
              className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
            >
              <option value="info">Info</option>
              <option value="event">Tournament / Event</option>
              <option value="warning">Warning / Maintenance Notice</option>
            </select>
            <button type="submit" className="ml-2 rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white">
              Publish
            </button>
          </form>

          <div className="space-y-2 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            <h2 className="text-sm font-bold">Published Announcements</h2>
            {announcements.map((a) => (
              <div key={a.id} className="flex items-start justify-between gap-2 rounded-xl bg-[var(--pc-bg)]/50 p-3 text-xs">
                <div>
                  <div className="font-bold text-[var(--pc-text)]">{a.title}</div>
                  <p className="mt-0.5 text-[var(--pc-text-muted)]">{a.body}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!token) return;
                    await api.adminDeleteAnnouncement(token, a.id);
                    flash('Announcement deleted.');
                    void loadTab('announcements');
                  }}
                  className="rounded-lg p-1.5 text-red-300 hover:bg-red-500/20"
                  title="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {announcements.length === 0 && <p className="text-xs text-[var(--pc-text-muted)]">No announcements yet.</p>}
          </div>
        </div>
      )}

      {/* CONFIG & MAINTENANCE TAB */}
      {tab === 'config' && overview && (
        <div className="space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pc-border)] pb-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold">
                <PauseCircle className="h-4 w-4 text-amber-300" /> Maintenance Mode
              </div>
              <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                Blocks non-admin gameplay/lobby endpoints with HTTP 503 while preserving admin access.
              </p>
            </div>
            <button
              type="button"
              data-testid="admin-toggle-maintenance"
              onClick={() =>
                void handleUpdateConfig(
                  { maintenance_mode: !overview.config.maintenance_mode, maintenance_message: maintMessage },
                  overview.config.maintenance_mode ? 'Maintenance mode disabled.' : 'Maintenance mode enabled.'
                )
              }
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                overview.config.maintenance_mode
                  ? 'bg-amber-500 text-[#090D19]'
                  : 'border border-[var(--pc-border)] bg-[var(--pc-elevated)] text-[var(--pc-text)]'
              }`}
            >
              {overview.config.maintenance_mode ? 'Disable Maintenance' : 'Enable Maintenance'}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-[var(--pc-text-muted)]">Maintenance Banner Message</label>
              <input
                type="text"
                value={maintMessage}
                onChange={(e) => setMaintMessage(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleUpdateConfig(
                    { allow_guest_accounts: !overview.config.allow_guest_accounts },
                    'Updated guest account setting.'
                  )
                }
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-bold"
              >
                Guests: {overview.config.allow_guest_accounts ? 'Enabled' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleUpdateConfig(
                    { allow_registrations: !overview.config.allow_registrations },
                    'Updated registration setting.'
                  )
                }
                className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2 text-xs font-bold"
              >
                Signups: {overview.config.allow_registrations ? 'Enabled' : 'Paused'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AUDIT LOGS TAB */}
      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--pc-border)] text-[11px] uppercase text-[var(--pc-text-muted)]">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--pc-border)]">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-[var(--pc-text-muted)]">
                    {new Date(l.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 font-bold">@{l.admin}</td>
                  <td className="font-mono-num px-4 py-2.5 text-[#A78BFA]">{l.action}</td>
                  <td className="px-4 py-2.5">{l.summary}</td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-[var(--pc-text-muted)]">
                    No administrative actions logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AdminDashboardPage;
