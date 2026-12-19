import type { GameState } from '../game-engine/types';
import { BOARD_THEMES, type BoardThemeId } from '../themes/boardThemes';
import { getRankTier } from './ranks';

export interface MatchPosterOptions {
  state: GameState;
  modeLabel: string;
  headline: string;
  reasonText: string;
  players: Array<{
    name: string;
    elo?: number;
    avatarColor?: string;
    accuracy?: number;
    isWinner?: boolean;
  }>;
  totalPlies: number;
  openingName?: string | null;
  eloDelta?: number | null;
  themeId?: BoardThemeId;
}

const DEFAULT_PAWN_COLORS = ['#8B5CF6', '#22D3EE', '#F59E0B', '#EC4899'];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function renderBoardToCanvas(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  x0: number,
  y0: number,
  size: number,
  themeId: BoardThemeId = 'midnight'
): void {
  const theme = BOARD_THEMES[themeId] ?? BOARD_THEMES.midnight;
  const N = state.boardSize;
  const pad = size * 0.055;
  const inner = size - pad * 2;
  const gap = inner * 0.024;
  const cell = (inner - gap * (N - 1)) / N;
  const step = cell + gap;

  ctx.save();
  // Board frame
  drawRoundedRect(ctx, x0, y0, size, size, 22);
  ctx.fillStyle = theme.boardBg;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = theme.boardBorder;
  ctx.stroke();

  // Goal edge strips
  ctx.fillStyle = theme.p1Color;
  ctx.fillRect(x0 + pad, y0 + pad - 7, inner, 4);
  ctx.fillStyle = theme.p2Color;
  ctx.fillRect(x0 + pad, y0 + pad + inner + 3, inner, 4);

  // Cells
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const cx = x0 + pad + c * step;
      const cy = y0 + pad + r * step;
      drawRoundedRect(ctx, cx, cy, cell, cell, Math.max(4, cell * 0.16));
      if (r === 0) ctx.fillStyle = theme.goalP1Bg;
      else if (r === N - 1) ctx.fillStyle = theme.goalP2Bg;
      else ctx.fillStyle = theme.cellBg;
      ctx.fill();
    }
  }

  // Walls
  const wallThick = Math.max(4, gap * 0.85);
  const wallOff = (gap - wallThick) / 2;
  for (const w of state.walls) {
    const wx =
      w.orientation === 'H'
        ? x0 + pad + w.col * step
        : x0 + pad + w.col * step + cell + wallOff;
    const wy =
      w.orientation === 'H'
        ? y0 + pad + w.row * step + cell + wallOff
        : y0 + pad + w.row * step;
    const ww = w.orientation === 'H' ? cell * 2 + gap : wallThick;
    const wh = w.orientation === 'H' ? wallThick : cell * 2 + gap;
    drawRoundedRect(ctx, wx, wy, ww, wh, wallThick / 2);
    ctx.fillStyle = theme.wallColor;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = theme.wallStroke;
    ctx.stroke();
  }

  // Pawns
  state.players.forEach((p, idx) => {
    if (p.eliminated) return;
    const px = x0 + pad + p.position.col * step + cell / 2;
    const py = y0 + pad + p.position.row * step + cell / 2;
    const color =
      idx === 0
        ? theme.p1Color
        : idx === 1
          ? theme.p2Color
          : DEFAULT_PAWN_COLORS[idx % DEFAULT_PAWN_COLORS.length];

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(px, py, cell * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F8FAFC';
    ctx.stroke();
    ctx.restore();
  });

  ctx.restore();
}

export function exportMatchPosterPng(opts: MatchPosterOptions): boolean {
  if (typeof document === 'undefined') return false;
  const W = 1200;
  const H = 675;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  // Midnight Navy premium gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#090D16');
  bgGrad.addColorStop(0.55, '#101725');
  bgGrad.addColorStop(1, '#141B2D');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top-left violet & bottom-right cyan ambient glows
  const g1 = ctx.createRadialGradient(180, 120, 10, 180, 120, 420);
  g1.addColorStop(0, 'rgba(139, 92, 246, 0.22)');
  g1.addColorStop(1, 'rgba(139, 92, 246, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(1020, 560, 10, 1020, 560, 420);
  g2.addColorStop(0, 'rgba(34, 211, 238, 0.18)');
  g2.addColorStop(1, 'rgba(34, 211, 238, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Outer subtle border
  drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 28);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Left side: Brand + Match Outcome + Players
  ctx.fillStyle = '#8B5CF6';
  ctx.font = '800 18px Inter, system-ui, sans-serif';
  ctx.fillText('PATHCLASH · EVERY MOVE MATTERS', 58, 76);

  // Mode pill
  drawRoundedRect(ctx, 58, 96, 190, 32, 16);
  ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
  ctx.fill();
  ctx.fillStyle = '#C4B5FD';
  ctx.font = '700 13px Inter, system-ui, sans-serif';
  ctx.fillText(opts.modeLabel.toUpperCase(), 76, 117);

  // Headline
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '900 46px Inter, system-ui, sans-serif';
  ctx.fillText(opts.headline.slice(0, 24), 58, 192);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px Inter, system-ui, sans-serif';
  ctx.fillText(opts.reasonText.slice(0, 54), 58, 226);

  if (opts.openingName) {
    ctx.fillStyle = '#22D3EE';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText(`Opening: ${opts.openingName}`, 58, 260);
  }

  // Player cards
  let py = 292;
  opts.players.slice(0, 4).forEach((p, idx) => {
    drawRoundedRect(ctx, 58, py, 515, 62, 16);
    ctx.fillStyle = p.isWinner ? 'rgba(251, 191, 36, 0.14)' : 'rgba(23, 33, 51, 0.9)';
    ctx.fill();
    ctx.strokeStyle = p.isWinner ? 'rgba(251, 191, 36, 0.5)' : 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Avatar dot
    ctx.beginPath();
    ctx.arc(92, py + 31, 17, 0, Math.PI * 2);
    ctx.fillStyle = p.avatarColor || DEFAULT_PAWN_COLORS[idx % DEFAULT_PAWN_COLORS.length];
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 14px Inter, system-ui, sans-serif';
    ctx.fillText((p.name[0] || 'P').toUpperCase(), 87, py + 36);

    // Name + Rank tier
    ctx.fillStyle = '#F1F5F9';
    ctx.font = '800 18px Inter, system-ui, sans-serif';
    ctx.fillText(`${p.name}${p.isWinner ? ' 🏆' : ''}`, 122, py + 28);

    const tier = typeof p.elo === 'number' ? getRankTier(p.elo) : null;
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 13px JetBrains Mono, monospace';
    const subParts: string[] = [];
    if (tier && typeof p.elo === 'number') subParts.push(`${tier.emblem} ${tier.label} · ${p.elo} ELO`);
    if (typeof p.accuracy === 'number') subParts.push(`Accuracy ${p.accuracy}%`);
    ctx.fillText(subParts.join('  |  ') || `Seat ${idx + 1}`, 122, py + 48);

    py += 74;
  });

  // Bottom stat strip
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 14px JetBrains Mono, monospace';
  const statLine = [
    `MOVES: ${opts.totalPlies}`,
    `WALLS: ${opts.state.walls.length}`,
    opts.eloDelta !== null && opts.eloDelta !== undefined
      ? `ELO: ${opts.eloDelta >= 0 ? `+${opts.eloDelta}` : opts.eloDelta}`
      : null,
  ]
    .filter(Boolean)
    .join('   ·   ');
  ctx.fillText(statLine, 58, H - 68);

  ctx.fillStyle = '#64748B';
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.fillText('Play free at pathclashgame.vercel.app', 58, H - 42);

  // Right side: Crisp rendered final board
  renderBoardToCanvas(ctx, opts.state, 622, 62, 520, opts.themeId ?? 'midnight');

  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `pathclash-match-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

export async function exportReplayVideoWebm(opts: {
  states: GameState[];
  title: string;
  themeId?: BoardThemeId;
  onProgress?: (pct: number) => void;
}): Promise<{ ok: boolean; error?: string }> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { ok: false, error: 'Video recording is not supported in this browser.' };
  }
  const canvas = document.createElement('canvas');
  const W = 720;
  const H = 820;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    return { ok: false, error: 'Canvas stream capture is not supported in this browser.' };
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : '';
  if (!mimeType) {
    return { ok: false, error: 'WebM video export is not supported on this device.' };
  }

  const stream = canvas.captureStream(30);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_200_000 });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();
  const total = Math.max(1, opts.states.length);
  const frameMs = Math.max(110, Math.min(340, Math.round(4800 / total)));

  for (let i = 0; i < opts.states.length; i++) {
    const st = opts.states[i];
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#8B5CF6';
    ctx.font = '800 16px Inter, system-ui, sans-serif';
    ctx.fillText('PATHCLASH REPLAY', 36, 40);

    ctx.fillStyle = '#F1F5F9';
    ctx.font = '800 22px Inter, system-ui, sans-serif';
    ctx.fillText(opts.title.slice(0, 42), 36, 72);

    ctx.fillStyle = '#22D3EE';
    ctx.font = '700 15px JetBrains Mono, monospace';
    ctx.fillText(`PLY ${i} / ${opts.states.length - 1}`, W - 150, 44);

    renderBoardToCanvas(ctx, st, 36, 96, 648, opts.themeId ?? 'midnight');

    ctx.fillStyle = '#64748B';
    ctx.font = '600 14px Inter, system-ui, sans-serif';
    ctx.fillText('pathclashgame.vercel.app', 36, H - 28);

    opts.onProgress?.(Math.round(((i + 1) / total) * 100));
    await new Promise((r) => window.setTimeout(r, i === opts.states.length - 1 ? 850 : frameMs));
  }

  recorder.stop();
  await stopped;

  const blob = new Blob(chunks, { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pathclash-replay-${Date.now()}.webm`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { ok: true };
}
