export type DailyMoveMark = 'optimal' | 'hint' | 'miss';

export interface DailyClashRecord {
  dateKey: string;
  clashNumber: number;
  solved: boolean;
  marks: DailyMoveMark[];
  totalSteps: number;
  usedHint: boolean;
  solveSeconds: number;
}

const STORAGE_KEY = 'pathclash-daily-clash-v1';
const EPOCH_UTC_MS = Date.UTC(2026, 0, 1); // Daily Clash #1 = 2026-01-01

export function getTodayUtcDateKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyClashNumber(dateKey = getTodayUtcDateKey()): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const ts = Date.UTC(y, (m || 1) - 1, d || 1);
  return Math.max(1, Math.floor((ts - EPOCH_UTC_MS) / 86_400_000) + 1);
}

export function loadDailyClashRecord(dateKey = getTodayUtcDateKey()): DailyClashRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, DailyClashRecord>;
    return map[dateKey] ?? null;
  } catch {
    return null;
  }
}

export function saveDailyClashRecord(record: DailyClashRecord): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, DailyClashRecord>) : {};
    map[record.dateKey] = record;
    // Retain latest 60 days
    const keys = Object.keys(map).sort().slice(-60);
    const trimmed: Record<string, DailyClashRecord> = {};
    for (const k of keys) trimmed[k] = map[k];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota issues
  }
}

export function buildDailyClashShareText(params: {
  clashNumber: number;
  streak: number;
  marks: DailyMoveMark[];
  totalSteps: number;
  solveSeconds: number;
  usedHint: boolean;
  title?: string;
}): string {
  const emojiRow = params.marks
    .map((m) => (m === 'optimal' ? '🟩' : m === 'hint' ? '🟨' : '🟥'))
    .join('');
  const cleanMoves = params.marks.length || params.totalSteps;
  const mins = Math.floor(params.solveSeconds / 60);
  const secs = String(params.solveSeconds % 60).padStart(2, '0');
  const timeLabel = mins > 0 ? `${mins}m ${secs}s` : `${params.solveSeconds}s`;

  return [
    `PathClash Daily #${params.clashNumber} 🧩`,
    `🔥 Streak: ${Math.max(1, params.streak)} | 🎯 ${cleanMoves}/${params.totalSteps} moves | ⏱ ${timeLabel}${params.usedHint ? ' (Hint)' : ''}`,
    emojiRow || '🟩',
    'Play today’s board: https://pathclashgame.vercel.app/puzzles',
  ].join('\n');
}
