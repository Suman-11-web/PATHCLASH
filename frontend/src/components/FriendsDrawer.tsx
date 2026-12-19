import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Swords,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  type DirectChallengeDTO,
  type FriendEntryDTO,
} from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useOnlineStore } from '../stores/useOnlineStore';
import { getRankTier } from '../utils/ranks';

interface FriendsDrawerProps {
  open: boolean;
  onClose: () => void;
  onEnterOnlineMatch: () => void;
  onOpenProfile?: (username: string) => void;
}

export const FriendsDrawer: React.FC<FriendsDrawerProps> = ({
  open,
  onClose,
  onEnterOnlineMatch,
  onOpenProfile,
}) => {
  const token = useAuthStore((s) => s.token);
  const ensureSession = useAuthStore((s) => s.ensureSession);
  const loadMatch = useOnlineStore((s) => s.loadMatch);

  const [friends, setFriends] = useState<FriendEntryDTO[]>([]);
  const [incomingReq, setIncomingReq] = useState<FriendEntryDTO[]>([]);
  const [incomingChallenges, setIncomingChallenges] = useState<DirectChallengeDTO[]>([]);
  const [outgoingChallenges, setOutgoingChallenges] = useState<DirectChallengeDTO[]>([]);
  const [addUsername, setAddUsername] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const activeToken = token ?? (await ensureSession());
    if (!activeToken) return;
    try {
      const data = await api.listFriends(activeToken);
      setFriends(data.friends);
      setIncomingReq(data.incoming_requests);
      setIncomingChallenges(data.incoming_challenges);
      setOutgoingChallenges(data.outgoing_challenges);

      // If an outgoing challenge was accepted, jump straight into the live match!
      const accepted = data.outgoing_challenges.find((c) => c.status === 'accepted' && c.match_id);
      if (accepted?.match_id) {
        const ok = await loadMatch(accepted.match_id);
        if (ok) {
          onClose();
          onEnterOnlineMatch();
        }
      }
    } catch {
      // ignore transient poll failures
    }
  }, [token, ensureSession, loadMatch, onClose, onEnterOnlineMatch]);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const id = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(id);
  }, [open, refresh]);

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = addUsername.trim();
    if (!uname) return;
    const activeToken = token ?? (await ensureSession());
    if (!activeToken) return;
    setStatusMsg(null);
    try {
      const res = await api.sendFriendRequest(uname, activeToken);
      setAddUsername('');
      setStatusMsg(
        res.status === 'accepted' || res.status === 'already_friends'
          ? `You are now friends with @${uname}!`
          : `Friend request sent to @${uname}.`
      );
      void refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not send request.');
    }
  };

  const handleChallenge = async (username: string, sec: number, inc: number) => {
    const activeToken = token ?? (await ensureSession());
    if (!activeToken) return;
    setBusyId(`ch-${username}`);
    setStatusMsg(null);
    try {
      await api.sendDirectChallenge(
        { username, time_control_sec: sec, increment_sec: inc, board_size: 9, walls_per_player: 10 },
        activeToken
      );
      setStatusMsg(`Challenge sent to @${username}! Waiting for acceptance…`);
      void refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not send challenge.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondChallenge = async (challengeId: string, action: 'accept' | 'decline' | 'cancel') => {
    const activeToken = token ?? (await ensureSession());
    if (!activeToken) return;
    setBusyId(challengeId);
    try {
      const res = await api.respondDirectChallenge(challengeId, action, activeToken);
      if (action === 'accept' && res.match?.id) {
        const ok = await loadMatch(res.match.id);
        if (ok) {
          onClose();
          onEnterOnlineMatch();
          return;
        }
      }
      void refresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Challenge action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRespondFriend = async (friendshipId: number, action: 'accept' | 'decline' | 'remove') => {
    const activeToken = token ?? (await ensureSession());
    if (!activeToken) return;
    setBusyId(`fr-${friendshipId}`);
    try {
      await api.respondFriendRequest(friendshipId, action, activeToken);
      void refresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
        >
          <motion.div
            data-testid="friends-drawer"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-sm flex-col border-l border-[var(--pc-border)] bg-[var(--pc-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--pc-border)] px-5 py-4">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#8B5CF6]" />
                <h2 className="text-sm font-extrabold text-[var(--pc-text)]">Friends &amp; Challenges</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close friends drawer"
                className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* Add friend by username */}
              <form onSubmit={handleAddFriend} className="flex gap-2">
                <input
                  type="text"
                  value={addUsername}
                  onChange={(e) => setAddUsername(e.target.value)}
                  placeholder="Add by @username…"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs text-[var(--pc-text)] placeholder:text-[var(--pc-text-muted)] focus:border-[#8B5CF6] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#8B5CF6] px-3 py-2 text-xs font-bold text-white hover:bg-[#7C3AED]"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Add
                </button>
              </form>

              {statusMsg && (
                <div className="rounded-xl border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-3 py-2 text-xs text-[var(--pc-text)]">
                  {statusMsg}
                </div>
              )}

              {/* Incoming Live Challenges */}
              {incomingChallenges.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-500">
                    Incoming Challenges ({incomingChallenges.length})
                  </div>
                  {incomingChallenges.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3"
                    >
                      <div className="text-xs font-bold text-[var(--pc-text)]">
                        ⚔️ {ch.challenger.display_name} challenged you!
                      </div>
                      <div className="mt-0.5 font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                        {ch.board_size}×{ch.board_size} · {Math.round(ch.time_control_sec / 60)}+{ch.increment_sec}
                      </div>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === ch.id}
                          onClick={() => void handleRespondChallenge(ch.id, 'accept')}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          <Check className="h-3.5 w-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyId === ch.id}
                          onClick={() => void handleRespondChallenge(ch.id, 'decline')}
                          className="rounded-lg border border-[var(--pc-border)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text-muted)]"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Outgoing Pending Challenges */}
              {outgoingChallenges.filter((c) => c.status === 'pending').length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                    Sent Challenges
                  </div>
                  {outgoingChallenges
                    .filter((c) => c.status === 'pending')
                    .map((ch) => (
                      <div
                        key={ch.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2 text-xs"
                      >
                        <span className="truncate text-[var(--pc-text)]">
                          Waiting on <strong>{ch.challenged.display_name}</strong>…
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRespondChallenge(ch.id, 'cancel')}
                          className="text-[11px] font-semibold text-rose-400 hover:underline"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {/* Incoming Friend Requests */}
              {incomingReq.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#8B5CF6]">
                    Friend Requests ({incomingReq.length})
                  </div>
                  {incomingReq.map((req) => (
                    <div
                      key={req.friendship_id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                          {req.player.display_name}
                        </div>
                        <div className="text-[10px] text-[var(--pc-text-muted)]">@{req.player.username}</div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRespondFriend(req.friendship_id, 'accept')}
                          className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespondFriend(req.friendship_id, 'decline')}
                          className="rounded-lg border border-[var(--pc-border)] px-2 py-1 text-[11px] text-[var(--pc-text-muted)]"
                        >
                          Ignore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Accepted Friends List */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                  Friends ({friends.length})
                </div>
                {friends.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[var(--pc-border)] p-4 text-center text-xs text-[var(--pc-text-muted)]">
                    No friends added yet. Add a friend by username or from any player&apos;s Profile to challenge them in 1 tap!
                  </p>
                ) : (
                  friends.map((f) => {
                    const tier = getRankTier(f.player.elo_rating);
                    return (
                      <div
                        key={f.friendship_id}
                        className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenProfile?.(f.player.username);
                            }}
                            className="flex min-w-0 items-center gap-2 text-left"
                          >
                            <span className="relative">
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                                style={{ backgroundColor: f.player.avatar_color }}
                              >
                                {f.player.display_name.slice(0, 2).toUpperCase()}
                              </span>
                              <span
                                className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--pc-bg)] ${
                                  f.is_online ? 'bg-emerald-400' : 'bg-slate-500'
                                }`}
                              />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold text-[var(--pc-text)]">
                                {f.player.display_name}
                              </div>
                              <div className="text-[10px] text-[var(--pc-text-muted)]">
                                {tier.emblem} {f.player.elo_rating} · {f.is_online ? 'Online Now' : 'Offline'}
                              </div>
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={busyId === `ch-${f.player.username}`}
                            onClick={() => void handleChallenge(f.player.username, 180, 2)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#8B5CF6]/18 px-2.5 py-1.5 text-[11px] font-bold text-[#7C3AED] transition hover:bg-[#8B5CF6] hover:text-white dark:text-[#C4B5FD]"
                          >
                            <Swords className="h-3 w-3" /> 3+2
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
