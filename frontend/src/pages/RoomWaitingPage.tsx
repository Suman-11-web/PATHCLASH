import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Link2,
  Loader2,
  Play,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { copyToClipboard } from '../services/debug';
import { useAuthStore } from '../stores/useAuthStore';
import { useOnlineStore } from '../stores/useOnlineStore';

interface RoomWaitingPageProps {
  onMatchStarted: (matchId: string) => void;
  onLeave: () => void;
}

export const RoomWaitingPage: React.FC<RoomWaitingPageProps> = ({
  onMatchStarted,
  onLeave,
}) => {
  const room = useOnlineStore((s) => s.room);
  const pollRoom = useOnlineStore((s) => s.pollRoom);
  const heartbeatRoom = useOnlineStore((s) => s.heartbeatRoom);
  const toggleReady = useOnlineStore((s) => s.toggleReady);
  const startRoomNow = useOnlineStore((s) => s.startRoomNow);
  const leaveRoom = useOnlineStore((s) => s.leaveRoom);
  const errorToast = useOnlineStore((s) => s.errorToast);
  const profile = useAuthStore((s) => s.profile);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // Sync ?join=CODE URL for easy reload recovery
  useEffect(() => {
    if (!room) return;
    const url = new URL(window.location.href);
    url.searchParams.set('join', room.code);
    window.history.replaceState({}, '', url.toString());
  }, [room?.code]);

  // Authoritative heartbeat + room state polling (visibility-aware)
  useEffect(() => {
    if (!room) return;
    const tick = async () => {
      if (document.visibilityState !== 'visible') return;
      const matchId = room.viewer_joined ? await heartbeatRoom() : await pollRoom();
      if (matchId) onMatchStarted(matchId);
    };
    const id = window.setInterval(() => {
      void tick();
    }, 1200);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [room?.code, room?.viewer_joined, heartbeatRoom, pollRoom, onMatchStarted]);

  if (!room) return null;

  const inviteUrl = `${window.location.origin}/?join=${room.code}`;
  const me = room.participants.find((p) => p.profile.id === profile?.id);
  const totalSeats = room.player_count || 2;
  const occupiedCount = room.occupied_seats ?? room.participants.length;
  const readyCount = room.ready_count ?? room.participants.filter((p) => p.is_ready).length;
  const roomState = room.room_state ?? room.status.toUpperCase();
  const isClosed = roomState === 'CANCELLED' || roomState === 'EXPIRED';

  const copyText = async (val: string, kind: 'code' | 'link') => {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    }
  };

  const handleReady = async () => {
    const matchId = await toggleReady(!(me?.is_ready ?? false));
    if (matchId) onMatchStarted(matchId);
  };

  const handleConfirmLeave = async () => {
    setLeaving(true);
    setConfirmLeaveOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('join');
    window.history.replaceState({}, '', url.toString());
    await leaveRoom();
    setLeaving(false);
    onLeave();
  };

  const seatColors = ['#8B5CF6', '#22D3EE', '#F59E0B', '#F43F5E'];
  const seatEdges = ['South', 'North', 'West', 'East'];

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-8">
      <div className="mb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid="room-leave-btn"
          disabled={leaving}
          onClick={() => setConfirmLeaveOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] transition hover:border-red-400/50 hover:text-red-200 disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Leave Room
        </button>

        <span
          data-testid="room-state-badge"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
            roomState === 'STARTING' || roomState === 'READY'
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : isClosed
                ? 'border-red-500/40 bg-red-500/15 text-red-300'
                : 'border-[#22D3EE]/35 bg-[#22D3EE]/10 text-[#67E8F9]'
          }`}
        >
          {roomState}
        </span>
      </div>

      <div className="rounded-3xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 shadow-xl sm:p-7">
        {/* Host Migration Banner */}
        {room.previous_host_name && room.host_display_name && (
          <div
            data-testid="host-migrated-banner"
            className="mb-4 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs font-semibold text-amber-200"
          >
            <Crown className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Host transferred from <strong>{room.previous_host_name}</strong> to{' '}
              <strong>{room.host_display_name}</strong>.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8B5CF6]/15 px-2.5 py-1 text-[11px] font-semibold text-[#A78BFA]">
              <Shield className="h-3.5 w-3.5" />
              {totalSeats === 4
                ? '4-Player Arena Room'
                : room.mode === 'ranked'
                  ? 'Ranked Room'
                  : 'Private Friend Room'}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-[var(--pc-text)]">
              {isClosed
                ? 'Room Closed'
                : occupiedCount < totalSeats
                  ? `Waiting for ${totalSeats - occupiedCount} more ${totalSeats - occupiedCount === 1 ? 'player' : 'players'}`
                  : readyCount < totalSeats
                    ? 'All Seats Filled — Ready Up'
                    : 'Launching Match…'}
            </h1>
            <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
              {totalSeats}P · {room.board_size}×{room.board_size} board · {room.walls_per_player} walls ·{' '}
              {room.time_control_sec > 0
                ? `${Math.floor(room.time_control_sec / 60)}+${room.increment_sec} clock`
                : 'Untimed'}
            </p>
          </div>

          <div className="rounded-2xl border border-[#22D3EE]/40 bg-[#22D3EE]/10 px-4 py-2.5 text-center">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#22D3EE]">
              Room Code
            </div>
            <div
              data-testid="room-code-display"
              className="font-mono-num mt-0.5 text-2xl font-extrabold tracking-widest text-[var(--pc-text)]"
            >
              {room.code}
            </div>
          </div>
        </div>

        {/* Share actions */}
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => copyText(room.code, 'code')}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-4 py-2.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[#8B5CF6]"
          >
            {copied === 'code' ? <Check className="h-4 w-4 text-[#22C55E]" /> : <Copy className="h-4 w-4" />}
            {copied === 'code' ? 'Code Copied' : 'Copy Room Code'}
          </button>
          <button
            type="button"
            onClick={() => copyText(inviteUrl, 'link')}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-4 py-2.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[#22D3EE]"
          >
            {copied === 'link' ? <Check className="h-4 w-4 text-[#22C55E]" /> : <Link2 className="h-4 w-4" />}
            {copied === 'link' ? 'Invite Link Copied' : 'Copy Invite Link'}
          </button>
        </div>

        {errorToast && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs text-red-200">
            {errorToast}
          </div>
        )}

        {/* Seat Cards */}
        <div className="mt-6 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <span className="inline-flex items-center gap-2">
              <Users className="h-3.5 w-3.5" /> Seats ({occupiedCount}/{totalSeats})
            </span>
            <span className="font-mono-num">
              {readyCount}/{totalSeats} Ready
            </span>
          </div>

          <div className={`grid gap-2.5 ${totalSeats === 4 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
            {Array.from({ length: totalSeats }, (_, seat) => seat).map((seat) => {
              const p = room.participants.find((part) => part.seat === seat);
              const isHost = Boolean(
                p && (p.is_host || p.profile.username === room.host_username)
              );
              const isDisconnected = p?.member_status === 'TEMPORARILY_DISCONNECTED';

              return (
                <div
                  key={seat}
                  data-testid={`room-seat-${seat}`}
                  className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 ${
                    p
                      ? p.is_ready
                        ? 'border-emerald-500/35 bg-emerald-500/8'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)]/60'
                      : 'border-dashed border-[var(--pc-border)] bg-[var(--pc-bg)]/35'
                  }`}
                >
                  {p ? (
                    <>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-8 w-8 shrink-0 rounded-full border-2 border-white/75"
                          style={{ backgroundColor: seatColors[seat] ?? '#8B5CF6' }}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[var(--pc-text)]">
                              {p.profile.display_name}
                            </span>
                            {p.profile.id === profile?.id && (
                              <span className="text-[11px] font-semibold text-[#A78BFA]">(You)</span>
                            )}
                            {isHost && (
                              <span
                                data-testid="room-host-badge"
                                className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"
                              >
                                <Crown className="h-2.5 w-2.5" /> Host
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono-num text-[10px] text-[var(--pc-text-muted)]">
                            <span>Elo {p.profile.elo_rating}</span>
                            <span>·</span>
                            <span>
                              Seat {seat + 1}
                              {totalSeats === 4 ? ` (${seatEdges[seat]})` : ''}
                            </span>
                            {isDisconnected ? (
                              <span className="inline-flex items-center gap-0.5 text-amber-300">
                                <WifiOff className="h-2.5 w-2.5" /> Reconnecting
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 text-emerald-400">
                                <Wifi className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          p.is_ready
                            ? 'bg-[#22C55E]/20 text-[#22C55E]'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {p.is_ready ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        {p.is_ready ? 'Ready' : 'Waiting'}
                      </span>
                    </>
                  ) : (
                    <div className="flex items-center gap-2.5 text-xs text-[var(--pc-text-muted)]">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#22D3EE]" />
                      <span>
                        Seat {seat + 1}
                        {totalSeats === 4 ? ` (${seatEdges[seat]})` : ''}: Open
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Ready & Start actions */}
        {me && !isClosed && (
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              data-testid="room-ready-btn"
              onClick={() => void handleReady()}
              className={`flex-1 rounded-2xl py-3.5 text-sm font-extrabold transition ${
                me.is_ready
                  ? 'border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] text-[var(--pc-text)] hover:border-amber-400'
                  : 'bg-[#22C55E] text-slate-950 hover:bg-[#16A34A]'
              }`}
            >
              {me.is_ready ? 'Ready! (Click to Unready)' : 'Mark Ready to Start'}
            </button>

            {room.viewer_is_host && roomState === 'READY' && (
              <button
                type="button"
                data-testid="room-start-now-btn"
                onClick={async () => {
                  const mid = await startRoomNow();
                  if (mid) onMatchStarted(mid);
                }}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#8B5CF6] px-5 py-3.5 text-sm font-extrabold text-white hover:bg-[#7C3AED]"
              >
                <Play className="h-4 w-4" /> Start Now
              </button>
            )}
          </div>
        )}
      </div>

      {/* Leave Room Confirmation Dialog */}
      {confirmLeaveOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="leave-room-confirm-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[var(--pc-text)]">Leave this room?</h3>
            <p className="mt-1.5 text-xs text-[var(--pc-text-muted)]">
              {room.viewer_is_host && occupiedCount > 1
                ? 'You are the current host. Leaving will automatically transfer host authority to the next seated player.'
                : occupiedCount <= 1
                  ? 'You are the only player seated. Leaving will close this waiting room.'
                  : 'Your seat will open up for another player.'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLeaveOpen(false)}
                className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text)]"
              >
                Stay in Room
              </button>
              <button
                type="button"
                data-testid="confirm-leave-room-btn"
                onClick={() => void handleConfirmLeave()}
                className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                Leave Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
