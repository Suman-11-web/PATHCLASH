import React, { useEffect, useState } from 'react';
import { Bot, Cpu, Globe, Lock, Play, Shield, Users, X } from 'lucide-react';
import { BOT_PERSONALITIES, type AIDifficulty, type BotPersonality } from '../ai/types';

export type ConfigDialogMode =
  | 'computer'
  | 'local'
  | 'friend'
  | 'four_player_online'
  | 'four_player_local'
  | 'quick'
  | 'ranked'
  | 'custom';

export interface MatchConfigResult {
  mode: ConfigDialogMode;
  boardSize: 7 | 9 | 11;
  wallsPerPlayer: number;
  timeControlSec: number;
  incrementSec: number;
  aiDifficulty: AIDifficulty;
  aiPersonality: BotPersonality;
  playerCount: 2 | 4;
  isPublic: boolean;
  localSeats: Array<'human' | AIDifficulty>;
}

interface MatchConfigDialogProps {
  open: boolean;
  mode: ConfigDialogMode | null;
  onClose: () => void;
  onStart: (cfg: MatchConfigResult) => void;
}

const TIME_PRESETS = [
  { label: '1+0 Bullet', sec: 60, inc: 0 },
  { label: '3+2 Blitz', sec: 180, inc: 2 },
  { label: '5+3 Rapid', sec: 300, inc: 3 },
  { label: '10+5 Classical', sec: 600, inc: 5 },
  { label: 'Untimed', sec: 0, inc: 0 },
];

const AI_LEVELS: Array<{ id: AIDifficulty; label: string; hint: string }> = [
  { id: 'beginner', label: 'Beginner', hint: 'Relaxed play' },
  { id: 'casual', label: 'Casual', hint: 'Basic blocking' },
  { id: 'intermediate', label: 'Intermediate', hint: 'Tactical search' },
  { id: 'advanced', label: 'Advanced', hint: 'Iterative deepening' },
  { id: 'expert', label: 'Expert', hint: 'Deep endgame AI' },
];

const TITLES: Record<ConfigDialogMode, { title: string; subtitle: string; cta: string }> = {
  quick: { title: 'Quick Play Matchmaking', subtitle: 'Fast 1v1 online pairing with server-validated clocks', cta: 'Find Match' },
  ranked: { title: 'Ranked Arena', subtitle: 'Competitive 1v1 Elo-rated matchmaking', cta: 'Enter Ranked Queue' },
  friend: { title: 'Play with Friends', subtitle: 'Create a shareable room code & invite link', cta: 'Create Room' },
  computer: { title: 'Play vs PathBot', subtitle: 'Offline & instant matches against 5 distinct AI engines', cta: 'Start Match' },
  local: { title: 'Local Pass & Play', subtitle: 'Two players competing on the same device', cta: 'Start Local Match' },
  four_player_online: { title: 'Four-Player Online Room', subtitle: '4 edges, 5 walls each, server-authoritative turns', cta: 'Create 4P Room' },
  four_player_local: { title: 'Four-Player Local Arena', subtitle: 'Mix human players and PathBot seats on one device', cta: 'Start 4P Match' },
  custom: { title: 'Custom Match Setup', subtitle: 'Configure board size, walls, clocks, and opponents', cta: 'Launch Custom Match' },
};

export const MatchConfigDialog: React.FC<MatchConfigDialogProps> = ({
  open,
  mode,
  onClose,
  onStart,
}) => {
  const [boardSize, setBoardSize] = useState<7 | 9 | 11>(9);
  const [wallsPerPlayer, setWallsPerPlayer] = useState(10);
  const [timeControlSec, setTimeControlSec] = useState(300);
  const [incrementSec, setIncrementSec] = useState(3);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('casual');
  const [aiPersonality, setAiPersonality] = useState<BotPersonality>('balanced');
  const [playerCount, setPlayerCount] = useState<2 | 4>(2);
  const [isPublic, setIsPublic] = useState(false);
  const [localSeats, setLocalSeats] = useState<Array<'human' | AIDifficulty>>([
    'human',
    'casual',
    'casual',
    'casual',
  ]);

  useEffect(() => {
    if (!mode) return;
    const is4P = mode === 'four_player_online' || mode === 'four_player_local';
    setPlayerCount(is4P ? 4 : 2);
    setWallsPerPlayer(is4P ? 5 : 10);
    setBoardSize(9);
    setTimeControlSec(mode === 'ranked' ? 300 : 300);
    setIncrementSec(3);
    setIsPublic(mode === 'four_player_online');
  }, [mode]);

  if (!open || !mode) return null;

  const meta = TITLES[mode];
  const showBoardAndWalls = mode !== 'quick' && mode !== 'ranked';
  const showAiDifficulty = mode === 'computer' || mode === 'custom';
  const showRoomVisibility = mode === 'friend' || mode === 'four_player_online';
  const showPlayerCount = mode === 'friend' || mode === 'custom';
  const show4PSeats = mode === 'four_player_local';
  const showTimeControl = true;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStart({
      mode,
      boardSize,
      wallsPerPlayer,
      timeControlSec,
      incrementSec,
      aiDifficulty,
      aiPersonality,
      playerCount,
      isPublic,
      localSeats,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={meta.title}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pc-border)] pb-3.5">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-[var(--pc-text)]">{meta.title}</h2>
            <p className="mt-0.5 text-xs text-[var(--pc-text-muted)]">{meta.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close configuration"
            className="rounded-lg p-1.5 text-[var(--pc-text-muted)] transition hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {showPlayerCount && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">Players</div>
              <div className="grid grid-cols-2 gap-2">
                {([2, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => {
                      setPlayerCount(cnt);
                      setWallsPerPlayer(cnt === 4 ? 5 : 10);
                    }}
                    className={`flex items-center justify-center gap-2 rounded-lg border py-2 text-xs font-bold transition ${
                      playerCount === cnt
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" /> {cnt} Players
                  </button>
                ))}
              </div>
            </div>
          )}

          {showAiDifficulty && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">
                <Cpu className="h-3.5 w-3.5 text-[#8B5CF6]" /> PathBot Difficulty
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {AI_LEVELS.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setAiDifficulty(lvl.id)}
                    title={lvl.hint}
                    className={`rounded-lg border px-1.5 py-2 text-center text-[11px] font-bold transition ${
                      aiDifficulty === lvl.id
                        ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    {lvl.label.slice(0, 5)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-[var(--pc-text-muted)]">
                Selected: <strong className="text-[var(--pc-text)]">{AI_LEVELS.find((l) => l.id === aiDifficulty)?.label}</strong> — {AI_LEVELS.find((l) => l.id === aiDifficulty)?.hint}
              </p>

              <div className="mt-3 mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">
                Bot Personality
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {BOT_PERSONALITIES.map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => setAiPersonality(bp.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      aiPersonality === bp.id
                        ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                    }`}
                  >
                    <div className="text-[11px] font-bold">
                      {bp.icon} {bp.label}
                    </div>
                    <div className="mt-0.5 text-[10px] opacity-80">{bp.tagline}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {showTimeControl && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">Time Control</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {TIME_PRESETS.filter((p) => (mode === 'ranked' ? p.sec > 0 : true)).map((p) => {
                  const active = timeControlSec === p.sec && incrementSec === p.inc;
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => {
                        setTimeControlSec(p.sec);
                        setIncrementSec(p.inc);
                      }}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-bold transition ${
                        active
                          ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                          : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {showBoardAndWalls && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">Board Size</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {([7, 9, 11] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setBoardSize(sz)}
                      className={`rounded-lg border py-1.5 font-mono-num text-xs font-bold transition ${
                        boardSize === sz
                          ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                          : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                      }`}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-[var(--pc-text-muted)]">
                  <span>Walls / Player</span>
                  <span className="font-mono-num text-[var(--pc-text)]">{wallsPerPlayer}</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={14}
                  value={wallsPerPlayer}
                  onChange={(e) => setWallsPerPlayer(Number(e.target.value))}
                  className="mt-2 w-full accent-[#8B5CF6]"
                />
              </div>
            </div>
          )}

          {showRoomVisibility && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">Room Visibility</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsPublic(false)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                    !isPublic
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" /> Private Code
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublic(true)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                    isPublic
                      ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-bg)] text-[var(--pc-text-muted)]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" /> Public Lobby
                </button>
              </div>
            </div>
          )}

          {show4PSeats && (
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--pc-text-muted)]">
                <Bot className="h-3.5 w-3.5 text-[#22D3EE]" /> Seat Control (South / North / West / East)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(['South (P1)', 'North (P2)', 'West (P3)', 'East (P4)'] as const).map((seatLabel, idx) => (
                  <label key={seatLabel} className="rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)] p-2">
                    <span className="block text-[10px] font-bold uppercase text-[var(--pc-text-muted)]">
                      {seatLabel}
                    </span>
                    <select
                      value={localSeats[idx]}
                      onChange={(e) => {
                        const next = [...localSeats];
                        next[idx] = e.target.value as 'human' | AIDifficulty;
                        setLocalSeats(next);
                      }}
                      className="mt-1 w-full bg-transparent text-xs font-semibold text-[var(--pc-text)] outline-none"
                    >
                      <option value="human">Human</option>
                      <option value="beginner">Bot · Beginner</option>
                      <option value="casual">Bot · Casual</option>
                      <option value="intermediate">Bot · Intermediate</option>
                      <option value="advanced">Bot · Advanced</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--pc-border)] pt-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="config-dialog-start-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED]"
            >
              {mode === 'ranked' ? <Shield className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {meta.cta}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
