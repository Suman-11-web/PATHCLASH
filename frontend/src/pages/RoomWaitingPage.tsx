import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Copy, Link2, Loader2, Shield, Users } from 'lucide-react';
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
  const { room, pollRoom, toggleReady, leaveRoom, errorToast } = useOnlineStore();
  const profile = useAuthStore((s) => s.profile);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (!room) return;
    const id = window.setInterval(async () => {
      const matchId = await pollRoom();
      if (matchId) onMatchStarted(matchId);
    }, 1200);
    return () => window.clearInterval(id);
  }, [room?.code, pollRoom, onMatchStarted]);

  if (!room) return null;

  const inviteUrl = `${window.location.origin}/?join=${room.code}`;
  const me = room.participants.find((p) => p.profile.id === profile?.id);

  const copyText = (val: string, kind: 'code' | 'link') => {
    void navigator.clipboard?.writeText(val);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  };

  const handleReady = async () => {
    const matchId = await toggleReady(!(me?.is_ready ?? false));
    if (matchId) onMatchStarted(matchId);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <button
        type="button"
        onClick={() => {
          leaveRoom();
          onLeave();
        }}
        className="mb-5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[var(--pc-border-strong)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Leave Room
      </button>

      <div className="rounded-3xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#8B5CF6]/15 px-2.5 py-1 text-[11px] font-semibold text-[#A78BFA]">
              <Shield className="h-3.5 w-3.5" />
              {room.player_count === 4 ? '4-Player Arena Room' : room.mode === 'ranked' ? 'Ranked Room' : 'Private Friend Room'}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-[var(--pc-text)]">
              {room.player_count === 4 ? 'Waiting for 4 Players' : 'Waiting for Opponent'}
            </h1>
            <p className="mt-1 text-xs text-[var(--pc-text-muted)]">
              {room.player_count || 2}P · {room.board_size}×{room.board_size} board · {room.walls_per_player} walls ·{' '}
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

        {/* Participants */}
        <div className="mt-6 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
            <Users className="h-3.5 w-3.5" /> Players ({room.participants.length}/{room.player_count || 2})
          </div>

          {Array.from({ length: room.player_count || 2 }, (_, seat) => seat).map((seat) => {
            const p = room.participants.find((part) => part.seat === seat);
            const seatColors = ['#8B5CF6', '#22D3EE', '#F59E0B', '#F43F5E'];
            const seatEdges = ['South', 'North', 'West', 'East'];
            return (
              <div
                key={seat}
                className="flex items-center justify-between rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-4 py-3.5"
              >
                {p ? (
                  <>
                    <div className="flex items-center gap-3">
                      <span
                        className="h-8 w-8 rounded-full border-2 border-white/75"
                        style={{ backgroundColor: seatColors[seat] ?? '#8B5CF6' }}
                      />
                      <div>
                        <div className="text-sm font-bold text-[var(--pc-text)]">
                          {p.profile.display_name}
                          {p.profile.id === profile?.id && (
                            <span className="ml-1.5 text-xs font-medium text-[#A78BFA]">(You)</span>
                          )}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                          Elo {p.profile.elo_rating} · Seat {seat + 1}{room.player_count === 4 ? ` (${seatEdges[seat]})` : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                        p.is_ready
                          ? 'bg-[#22C55E]/20 text-[#22C55E]'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {p.is_ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {p.is_ready ? 'Ready' : 'Not Ready'}
                    </span>
                  </>
                ) : (
                  <div className="flex items-center gap-3 text-xs text-[var(--pc-text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />
                    Seat {seat + 1}: waiting for player with code <strong className="font-mono-num text-[var(--pc-text)]">{room.code}</strong>…
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Ready toggle */}
        {me && (
          <div className="mt-6">
            <button
              type="button"
              data-testid="room-ready-btn"
              onClick={handleReady}
              className={`w-full rounded-2xl py-3.5 text-sm font-extrabold transition ${
                me.is_ready
                  ? 'border border-[var(--pc-border-strong)] bg-[var(--pc-elevated)] text-[var(--pc-text)] hover:border-amber-400'
                  : 'bg-[#22C55E] text-slate-950 hover:bg-[#16A34A]'
              }`}
            >
              {me.is_ready ? 'Ready! (Click to Unready)' : 'Mark Ready to Start'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
