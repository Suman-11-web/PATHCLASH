import React, { useEffect, useState } from 'react';
import {
  Award,
  Ban,
  Check,
  Eye,
  EyeOff,
  Flag,
  Flame,
  KeyRound,
  Lock,
  Palette,
  PlayCircle,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  TrendingUp,
  Trophy,
  UserPlus,
  UserRound,
} from 'lucide-react';
import {
  api,
  type PlayerPrivacyDTO,
  type PublicProfileDTO,
  type RatingHistoryPointDTO,
} from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useSettingsStore, type CosmeticSlot } from '../stores/useSettingsStore';
import { getEarnableCosmetics, getRankTier, getTierProgressPercent } from '../utils/ranks';

const AVATAR_SWATCHES = ['#8B5CF6', '#22D3EE', '#22C55E', '#F59E0B', '#EC4899', '#3B82F6'];

export type ProfileSectionTarget = 'overview' | 'history' | 'settings' | 'password';

interface ProfilePageProps {
  username: string | null;
  initialSection?: ProfileSectionTarget;
  onOpenReplay: (matchId: string) => void;
  onOpenNameModal: () => void;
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
  initialSection = 'overview',
  onOpenReplay,
  onOpenNameModal,
}) => {
  const {
    profile: myProfile,
    token,
    logout,
    updateAvatarColor,
    changePassword,
  } = useAuthStore();
  const equippedTrail = useSettingsStore((s) => s.equippedTrail);
  const equippedWallEffect = useSettingsStore((s) => s.equippedWallEffect);
  const equippedVictoryAura = useSettingsStore((s) => s.equippedVictoryAura);
  const equippedTitle = useSettingsStore((s) => s.equippedTitle);
  const setEquippedCosmetic = useSettingsStore((s) => s.setEquippedCosmetic);
  const targetUsername = username || myProfile?.username || null;
  const isOwnProfile = Boolean(
    myProfile && targetUsername && myProfile.username.toLowerCase() === targetUsername.toLowerCase()
  );

  const [data, setData] = useState<PublicProfileDTO | null>(null);
  const [loading, setLoading] = useState(Boolean(targetUsername));
  const [error, setError] = useState<string | null>(null);
  const [modeFilter, setModeFilter] = useState<string>('');
  const [resultFilter, setResultFilter] = useState<string>('');

  // Account Security, Privacy, Report & Block state
  const [privacy, setPrivacy] = useState<PlayerPrivacyDTO | null>(null);
  const [blockedList, setBlockedList] = useState<Array<{ username: string; display_name: string }>>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('stalling');
  const [reportDetails, setReportDetails] = useState('');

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
        if (!cancelled) {
          setData(res);
          if (res.profile.privacy) setPrivacy(res.profile.privacy);
        }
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

  useEffect(() => {
    if (!isOwnProfile || !token) return;
    api.listBlocks(token).then((r) => setBlockedList(r.blocked_players)).catch(() => {});
  }, [isOwnProfile, token]);

  useEffect(() => {
    if (!data || initialSection === 'overview') return;
    const sectionIdMap: Record<Exclude<ProfileSectionTarget, 'overview'>, string> = {
      history: 'match-history',
      settings: 'account-settings',
      password: 'change-password',
    };
    const el = document.getElementById(sectionIdMap[initialSection]);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [data, initialSection]);

  if (!targetUsername) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 text-center">
        <div className="pc-panel rounded-xl p-8">
          <UserRound className="mx-auto h-10 w-10 text-[#8B5CF6]" />
          <h1 className="mt-3 text-lg font-bold text-[var(--pc-text)]">Your Player Profile</h1>
          <p className="mt-1.5 text-xs text-[var(--pc-text-muted)]">
            Choose a player name or sign in to track your match history, achievements, puzzle streaks, and replays.
          </p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              data-testid="profile-set-name-btn"
              onClick={onOpenNameModal}
              className="rounded-lg bg-[#8B5CF6] px-5 py-2.5 text-xs font-bold text-white transition hover:bg-[#7C3AED]"
            >
              Player Account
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
  const displayAvatarColor = isOwnProfile && myProfile?.avatar_color ? myProfile.avatar_color : p.avatar_color;
  const rankTier = getRankTier(p.elo_rating);
  const tierProgress = getTierProgressPercent(p.elo_rating);
  const cosmetics = getEarnableCosmetics({
    wins: p.wins,
    elo: p.elo_rating,
    puzzlesSolved: data.puzzle_stats.solved_count,
    dailyStreak: Math.max(data.puzzle_stats.daily_streak, data.puzzle_stats.best_streak),
  });
  const unlockedCount = data.achievements.filter((a) => a.unlocked).length;

  const handleTogglePrivacy = async (key: keyof PlayerPrivacyDTO) => {
    if (!token || !privacy) return;
    try {
      const res = await api.updatePrivacy(token, { [key]: !privacy[key] });
      setPrivacy(res.privacy);
      setActionMsg('Privacy preference saved.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Failed to update privacy.');
    }
  };

  const handleAvatarColorChange = async (swatch: string) => {
    const ok = await updateAvatarColor(swatch);
    if (ok) {
      setData((prev) =>
        prev ? { ...prev, profile: { ...prev.profile, avatar_color: swatch } } : prev
      );
      setActionMsg('Badge color updated.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || pwBusy) return;
    setPwBusy(true);
    setActionMsg(null);
    const ok = await changePassword(currentPw, newPw);
    setPwBusy(false);
    if (ok) {
      setCurrentPw('');
      setNewPw('');
      setActionMsg('Password updated and session refreshed.');
    } else {
      setActionMsg(useAuthStore.getState().error || 'Password change failed.');
    }
  };

  const handleDeleteAccount = async () => {
    if (!token) return;
    try {
      await api.deleteAccount(token, myProfile?.is_guest ? { confirm: true } : { password: deletePw });
      await logout();
      setActionMsg('Account deleted.');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Could not delete account.');
    }
  };

  const handleAddFriend = async () => {
    if (!token) return;
    try {
      const res = await api.sendFriendRequest(p.username, token);
      setActionMsg(
        res.status === 'accepted' || res.status === 'already_friends'
          ? `You are now friends with @${p.username}!`
          : `Friend request sent to @${p.username}.`
      );
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Could not send friend request.');
    }
  };

  const handleBlockOther = async () => {
    if (!token) return;
    try {
      await api.blockPlayer(token, p.username);
      setActionMsg(`Blocked @${p.username}. You will no longer be matched together.`);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Could not block player.');
    }
  };

  const handleReportOther = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    try {
      await api.reportPlayer(token, { username: p.username, category: reportCategory, details: reportDetails });
      setReportOpen(false);
      setReportDetails('');
      setActionMsg(`Report submitted against @${p.username} for moderation review.`);
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Report failed.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-5 pb-24 lg:py-7 lg:pb-8">
      {actionMsg && (
        <div
          data-testid="profile-action-msg"
          className="rounded-xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/15 px-4 py-2.5 text-xs font-semibold text-[#E9D5FF]"
        >
          {actionMsg}
        </div>
      )}

      {/* Profile Hero */}
      <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-extrabold text-white shadow-lg"
              style={{ backgroundColor: displayAvatarColor }}
            >
              {p.display_name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold text-[var(--pc-text)]">{p.display_name}</h1>
                <span
                  data-testid="profile-rank-tier-badge"
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${rankTier.bgClass} ${rankTier.borderClass} ${rankTier.textClass}`}
                >
                  <span>{rankTier.emblem}</span>
                  <span>{rankTier.label} Tier</span>
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">
                @{p.username} · Joined {new Date(data.member_since).toLocaleDateString()}
              </p>
              <div className="mt-2 max-w-[240px]">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--pc-text-muted)]">
                  <span>{rankTier.label}</span>
                  <span className="font-mono-num">
                    {rankTier.nextElo ? `${p.elo_rating} / ${rankTier.nextElo} ELO` : 'Max Tier'}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--pc-elevated)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${tierProgress}%`, backgroundColor: rankTier.color }}
                  />
                </div>
              </div>
              {!isOwnProfile && token && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="profile-add-friend-btn"
                    onClick={() => void handleAddFriend()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#8B5CF6]/45 bg-[#8B5CF6]/15 px-2.5 py-1 text-[11px] font-bold text-[#7C3AED] hover:bg-[#8B5CF6] hover:text-white dark:text-[#C4B5FD]"
                  >
                    <UserPlus className="h-3 w-3" /> Add Friend
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-600 dark:text-amber-300"
                  >
                    <Flag className="h-3 w-3" /> Report
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBlockOther()}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-bold text-red-500 dark:text-red-300"
                  >
                    <Ban className="h-3 w-3" /> Block
                  </button>
                </div>
              )}
            </div>
          </div>

          {!data.is_private && (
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
          )}
        </div>

        {reportOpen && (
          <form onSubmit={handleReportOther} className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-[var(--pc-bg)]/70 p-4 text-xs">
            <div className="font-bold text-amber-300">Report @{p.username}</div>
            <select
              value={reportCategory}
              onChange={(e) => setReportCategory(e.target.value)}
              className="w-full rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2"
            >
              <option value="cheating">Suspected Engine / Fair-Play Violation</option>
              <option value="stalling">Intentional Stalling / Timeout Abuse</option>
              <option value="harassment">Unsporting Behavior</option>
              <option value="inappropriate_name">Inappropriate Username</option>
              <option value="other">Other</option>
            </select>
            <textarea
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Describe the incident..."
              rows={2}
              className="w-full rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-2"
            />
            <button type="submit" className="rounded-lg bg-amber-500 px-3.5 py-1.5 font-bold text-[#090D19]">
              Submit Report
            </button>
          </form>
        )}
      </div>

      {data.is_private ? (
        <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-8 text-center">
          <Lock className="mx-auto h-8 w-8 text-[var(--pc-text-muted)]" />
          <h2 className="mt-2 text-sm font-bold text-[var(--pc-text)]">This Profile is Private</h2>
          <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
            This player has chosen to keep their detailed match history and statistics private.
          </p>
        </div>
      ) : (
        <>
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
                  const st = data.mode_stats[m.key] ?? { wins: 0, losses: 0, draws: 0, win_rate: 0 };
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
                  <p className="mt-1 text-[11px] leading-snug text-[var(--pc-text-muted)]">{a.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Earnable Cosmetics */}
          <div
            data-testid="earnable-cosmetics-grid"
            className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#22D3EE]" />
                <h2 className="text-sm font-bold text-[var(--pc-text)]">Earnable Cosmetics</h2>
              </div>
              <span className="font-mono-num text-xs font-bold text-[#22D3EE]">
                {cosmetics.filter((c) => c.unlocked).length} / {cosmetics.length} Earned
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cosmetics.map((c) => {
                const slot: CosmeticSlot =
                  c.category === 'Pawn Trail'
                    ? 'trail'
                    : c.category === 'Wall Effect'
                      ? 'wall'
                      : c.category === 'Victory Aura'
                        ? 'aura'
                        : 'title';
                const isEquipped =
                  (slot === 'trail' && equippedTrail === c.id) ||
                  (slot === 'wall' && equippedWallEffect === c.id) ||
                  (slot === 'aura' && equippedVictoryAura === c.id) ||
                  (slot === 'title' && equippedTitle === c.id);
                return (
                  <div
                    key={c.id}
                    className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                      isEquipped
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/14 ring-1 ring-[#8B5CF6]/40'
                        : c.unlocked
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/45 opacity-75'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[var(--pc-text)]">
                          {c.icon} {c.title}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                            isEquipped
                              ? 'bg-[#8B5CF6] text-white'
                              : c.unlocked
                                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-[var(--pc-elevated)] text-[var(--pc-text-muted)]'
                          }`}
                        >
                          {isEquipped ? 'Equipped' : c.unlocked ? 'Unlocked' : c.progressText}
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[#A78BFA]">
                        {c.category}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--pc-text-muted)]">{c.requirement}</p>
                    </div>
                    {c.unlocked && isOwnProfile && (
                      <button
                        type="button"
                        data-testid={`equip-cosmetic-${c.id}`}
                        onClick={() => {
                          setEquippedCosmetic(slot, c.id);
                          setActionMsg(
                            isEquipped
                              ? `Unequipped ${c.title}.`
                              : `Equipped ${c.title} — live on your game board!`
                          );
                        }}
                        className={`mt-2.5 w-full rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                          isEquipped
                            ? 'border border-[#8B5CF6]/50 bg-[#8B5CF6]/20 text-[#7C3AED] dark:text-[#E9D5FF]'
                            : 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED]'
                        }`}
                      >
                        {isEquipped ? '✓ Equipped (Tap to Remove)' : 'Equip on Board'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Filterable Match History */}
          <div
            id="match-history"
            className="scroll-mt-16 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5"
          >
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
                  <option value="four_player">Four-Player Arena</option>
                  <option value="tournament">Tournament</option>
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
                  const others = m.players.filter((pl) => pl.id !== p.id).map((pl) => pl.display_name).join(', ');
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
                          <div className="text-xs font-bold text-[var(--pc-text)]">vs {others || 'Opponent'}</div>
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
        </>
      )}

      {/* Own Account Settings, Badge Color, Privacy & Password Security */}
      {isOwnProfile && token && (
        <div id="account-settings" className="scroll-mt-16 grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5">
            {/* Badge Color Customization (moved out of Auth Modal into Profile Settings) */}
            <div data-testid="profile-badge-color-section">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
                <Palette className="h-4 w-4 text-[#8B5CF6]" /> Badge Color
              </div>
              <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                Choose the accent color shown on your player avatar across lobbies and matches.
              </p>
              <div className="mt-2.5 flex items-center gap-2.5">
                {AVATAR_SWATCHES.map((swatch) => {
                  const selected = displayAvatarColor.toLowerCase() === swatch.toLowerCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      data-testid={`badge-swatch-${swatch.replace('#', '')}`}
                      onClick={() => void handleAvatarColorChange(swatch)}
                      aria-label={`Select badge color ${swatch}`}
                      className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
                        selected
                          ? 'ring-2 ring-[#8B5CF6] ring-offset-2 ring-offset-[var(--pc-surface)]'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch }}
                    >
                      {selected && <Check className="h-4 w-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {privacy && (
              <div className="space-y-2.5 border-t border-[var(--pc-border)] pt-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
                  <Lock className="h-4 w-4 text-[#22D3EE]" /> Privacy Controls
                </div>
                {(
                  [
                    ['profile_public', 'Public Profile & Match History'],
                    ['show_online_status', 'Show Online Presence'],
                    ['default_public_replays', 'Make New Replays Public by Default'],
                    ['allow_friend_requests', 'Allow Private Room Invites'],
                  ] as Array<[keyof PlayerPrivacyDTO, string]>
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between rounded-xl bg-[var(--pc-bg)]/50 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-[var(--pc-text)]">{label}</span>
                    <input
                      type="checkbox"
                      checked={privacy[key]}
                      onChange={() => void handleTogglePrivacy(key)}
                      className="h-4 w-4 accent-[#8B5CF6]"
                    />
                  </label>
                ))}

                {blockedList.length > 0 && (
                  <div className="pt-2">
                    <div className="text-xs font-bold text-[var(--pc-text-muted)]">Blocked Players</div>
                    <div className="mt-1.5 space-y-1">
                      {blockedList.map((b) => (
                        <div key={b.username} className="flex items-center justify-between rounded-lg bg-[var(--pc-bg)]/50 px-3 py-1.5 text-xs">
                          <span>@{b.username}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.unblockPlayer(token, b.username);
                              setBlockedList((prev) => prev.filter((x) => x.username !== b.username));
                            }}
                            className="text-[11px] font-bold text-[#A78BFA] hover:underline"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div
            id="change-password"
            className="scroll-mt-16 space-y-4 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5"
          >
            {!myProfile?.is_guest && (
              <form onSubmit={handleChangePassword} className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--pc-text)]">
                  <KeyRound className="h-4 w-4 text-[#8B5CF6]" /> Change Password
                </div>
                <div className="relative">
                  <input
                    data-testid="current-password-input"
                    type={showCurrentPw ? 'text' : 'password'}
                    placeholder="Current password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] py-2 pl-3 pr-9 text-xs text-[var(--pc-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPw((s) => !s)}
                    aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--pc-text-muted)]"
                  >
                    {showCurrentPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="relative">
                  <input
                    data-testid="new-password-input"
                    type={showNewPw ? 'text' : 'password'}
                    placeholder="New password (min 8 chars)"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    minLength={8}
                    required
                    className="w-full rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] py-2 pl-3 pr-9 text-xs text-[var(--pc-text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((s) => !s)}
                    aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--pc-text-muted)]"
                  >
                    {showNewPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="submit"
                  data-testid="update-password-btn"
                  disabled={pwBusy || !currentPw || newPw.length < 8}
                  className="rounded-xl bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
                >
                  {pwBusy ? 'Updating…' : 'Update Password'}
                </button>
              </form>
            )}

            <div className="border-t border-[var(--pc-border)] pt-3">
              <div className="flex items-center gap-2 text-xs font-bold text-red-400">
                <Trash2 className="h-3.5 w-3.5" /> Danger Zone — Delete Account
              </div>
              {!myProfile?.is_guest && (
                <input
                  type="password"
                  placeholder="Confirm password to permanently delete account"
                  value={deletePw}
                  onChange={(e) => setDeletePw(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-red-500/30 bg-[var(--pc-bg)] px-3 py-2 text-xs text-[var(--pc-text)]"
                />
              )}
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                className="mt-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-bold text-red-300 hover:bg-red-500/25"
              >
                {myProfile?.is_guest ? 'Delete Guest Session' : 'Permanently Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
