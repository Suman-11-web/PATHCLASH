import React, { useId } from 'react';
import { motion } from 'framer-motion';
import { useSettingsStore } from '../stores/useSettingsStore';

interface HeroBoardArtProps {
  compact?: boolean;
}

/**
 * Original isometric/perspective SVG tactical strategy board for the PathClash hero.
 * Depicts a 5x5 tactical arena deck with beveled tiles, realistic 3D-shaded barricades,
 * violet and cyan racing pawns, and a subtle strategic path indicator.
 */
export const HeroBoardArt: React.FC<HeroBoardArtProps> = ({ compact = false }) => {
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const uid = useId().replace(/:/g, '');
  const id = (name: string) => `${uid}-${name}`;

  // Isometric projection helper for a 5x5 board
  const N = 5;
  const tileW = 46;
  const tileH = 25;
  const originX = 210;
  const originY = 58;

  const iso = (r: number, c: number) => ({
    x: originX + (c - r) * (tileW / 2),
    y: originY + (c + r) * (tileH / 2),
  });

  const tilePolygon = (r: number, c: number, inset = 0.08) => {
    const a = iso(r + inset, c + inset);
    const b = iso(r + inset, c + 1 - inset);
    const d = iso(r + 1 - inset, c + 1 - inset);
    const e = iso(r + 1 - inset, c + inset);
    return `${a.x.toFixed(1)},${a.y.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)} ${d.x.toFixed(1)},${d.y.toFixed(1)} ${e.x.toFixed(1)},${e.y.toFixed(1)}`;
  };

  // Board deck corners
  const deckTop = iso(0, 0);
  const deckRight = iso(0, N);
  const deckBottom = iso(N, N);
  const deckLeft = iso(N, 0);
  const slabDepth = 16;

  // Pawn centers
  const p1 = iso(3.5, 2.5); // Violet pawn racing toward top-right (row 0)
  const p2 = iso(1.5, 2.5); // Cyan pawn racing toward bottom-left (row 4)

  // Tactical path waypoints for Violet pawn around the barricade
  const pathPts = [
    iso(3.5, 2.5),
    iso(3.5, 3.5),
    iso(2.5, 3.5),
    iso(1.5, 3.5),
    iso(0.5, 3.5),
  ];
  const pathD = pathPts
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  // 3D Barricade helper along a grid line
  const buildWall = (
    r1: number,
    c1: number,
    r2: number,
    c2: number,
    height: number,
    thickness: number
  ) => {
    const start = iso(r1, c1);
    const end = iso(r2, c2);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * (thickness / 2);
    const ny = (dx / len) * (thickness / 2);

    const b1 = { x: start.x + nx, y: start.y + ny };
    const b2 = { x: end.x + nx, y: end.y + ny };
    const b3 = { x: end.x - nx, y: end.y - ny };
    const b4 = { x: start.x - nx, y: start.y - ny };

    const t1 = { x: b1.x, y: b1.y - height };
    const t2 = { x: b2.x, y: b2.y - height };
    const t3 = { x: b3.x, y: b3.y - height };
    const t4 = { x: b4.x, y: b4.y - height };

    return {
      top: `${t1.x.toFixed(1)},${t1.y.toFixed(1)} ${t2.x.toFixed(1)},${t2.y.toFixed(1)} ${t3.x.toFixed(1)},${t3.y.toFixed(1)} ${t4.x.toFixed(1)},${t4.y.toFixed(1)}`,
      front: `${b1.x.toFixed(1)},${b1.y.toFixed(1)} ${b2.x.toFixed(1)},${b2.y.toFixed(1)} ${t2.x.toFixed(1)},${t2.y.toFixed(1)} ${t1.x.toFixed(1)},${t1.y.toFixed(1)}`,
      side: `${b2.x.toFixed(1)},${b2.y.toFixed(1)} ${b3.x.toFixed(1)},${b3.y.toFixed(1)} ${t3.x.toFixed(1)},${t3.y.toFixed(1)} ${t2.x.toFixed(1)},${t2.y.toFixed(1)}`,
    };
  };

  // Horizontal barricade between row 2 and row 3 (cols 1..3)
  const wallViolet = buildWall(2.0, 1.05, 2.0, 2.95, 13, 5.5);
  // Vertical barricade between col 3 and col 4 (rows 1..3)
  const wallCyan = buildWall(1.05, 3.0, 2.95, 3.0, 13, 5.5);
  // Secondary metallic/amber barricade near bottom-left
  const wallAmber = buildWall(3.0, 0.08, 3.0, 1.92, 11, 5);

  return (
    <div
      className={`pc-always-dark relative mx-auto w-full select-none ${
        compact ? 'max-w-[300px]' : 'max-w-[410px]'
      }`}
      aria-hidden="true"
    >
      {/* Subtle atmospheric deck glow */}
      <div
        className="pointer-events-none absolute inset-x-8 top-6 bottom-6 rounded-full opacity-35 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at 35% 40%, rgba(139, 92, 246, 0.45), transparent 62%), radial-gradient(ellipse at 70% 58%, rgba(34, 211, 238, 0.35), transparent 62%)',
        }}
      />

      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative"
      >
        <svg viewBox="0 0 420 260" className="h-auto w-full drop-shadow-[0_24px_34px_rgba(2,6,23,0.65)]">
          <defs>
            <linearGradient id={id('deck-top')} x1="80" y1="40" x2="340" y2="210" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#172338" />
              <stop offset="55%" stopColor="#101829" />
              <stop offset="100%" stopColor="#0B111E" />
            </linearGradient>
            <linearGradient id={id('slab-left')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1B2840" />
              <stop offset="100%" stopColor="#0D1422" />
            </linearGradient>
            <linearGradient id={id('slab-right')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#111A2C" />
              <stop offset="100%" stopColor="#070B13" />
            </linearGradient>
            <radialGradient id={id('pawn-violet')} cx="35%" cy="28%" r="70%">
              <stop offset="0%" stopColor="#DDD6FE" />
              <stop offset="48%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#4C1D95" />
            </radialGradient>
            <radialGradient id={id('pawn-cyan')} cx="35%" cy="28%" r="70%">
              <stop offset="0%" stopColor="#CFFAFE" />
              <stop offset="48%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#0E7490" />
            </radialGradient>
            <linearGradient id={id('wall-violet-top')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
            <linearGradient id={id('wall-cyan-top')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#A5F3FC" />
              <stop offset="100%" stopColor="#22D3EE" />
            </linearGradient>
            <linearGradient id={id('wall-amber-top')} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>

          {/* Soft ambient ground shadow */}
          <ellipse cx="210" cy="198" rx="146" ry="38" fill="rgba(2, 6, 23, 0.58)" />

          {/* 3D Board Slab Extrusion (Left & Right Bevels) */}
          <polygon
            points={`${deckLeft.x - 10},${deckLeft.y + 3} ${deckBottom.x},${deckBottom.y + 8} ${deckBottom.x},${deckBottom.y + 8 + slabDepth} ${deckLeft.x - 10},${deckLeft.y + 3 + slabDepth}`}
            fill={`url(#${id('slab-left')})`}
            stroke="rgba(148,163,184,0.16)"
            strokeWidth="1"
          />
          <polygon
            points={`${deckBottom.x},${deckBottom.y + 8} ${deckRight.x + 10},${deckRight.y + 3} ${deckRight.x + 10},${deckRight.y + 3 + slabDepth} ${deckBottom.x},${deckBottom.y + 8 + slabDepth}`}
            fill={`url(#${id('slab-right')})`}
            stroke="rgba(148,163,184,0.14)"
            strokeWidth="1"
          />

          {/* Main Board Deck Top Surface */}
          <polygon
            points={`${deckTop.x},${deckTop.y - 8} ${deckRight.x + 10},${deckRight.y + 3} ${deckBottom.x},${deckBottom.y + 8} ${deckLeft.x - 10},${deckLeft.y + 3}`}
            fill={`url(#${id('deck-top')})`}
            stroke="rgba(148,163,184,0.28)"
            strokeWidth="1.2"
          />

          {/* Goal Edge Accent Rails (Violet Top-Right Goal / Cyan Bottom-Left Goal) */}
          <line
            x1={deckTop.x + 6}
            y1={deckTop.y - 3}
            x2={deckRight.x + 2}
            y2={deckRight.y + 1}
            stroke="#8B5CF6"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.9"
          />
          <line
            x1={deckLeft.x - 2}
            y1={deckLeft.y + 4}
            x2={deckBottom.x - 4}
            y2={deckBottom.y + 4}
            stroke="#22D3EE"
            strokeWidth="3.2"
            strokeLinecap="round"
            opacity="0.9"
          />

          {/* 5x5 Isometric Tactical Tiles */}
          {Array.from({ length: N * N }, (_, idx) => {
            const r = Math.floor(idx / N);
            const c = idx % N;
            const isGoalTop = r === 0;
            const isGoalBottom = r === N - 1;
            const isHighlightPath = (r === 2 && c === 3) || (r === 1 && c === 3) || (r === 0 && c === 3);
            const fill = isGoalTop
              ? 'rgba(139, 92, 246, 0.22)'
              : isGoalBottom
              ? 'rgba(34, 211, 238, 0.18)'
              : isHighlightPath
              ? 'rgba(139, 92, 246, 0.11)'
              : '#162134';
            return (
              <polygon
                key={`${r}-${c}`}
                points={tilePolygon(r, c)}
                fill={fill}
                stroke="rgba(148, 163, 184, 0.16)"
                strokeWidth="0.9"
              />
            );
          })}

          {/* Strategic Path Arrow Indicator */}
          <motion.path
            d={pathD}
            fill="none"
            stroke="#A78BFA"
            strokeWidth="2.2"
            strokeDasharray="4 5"
            strokeLinecap="round"
            opacity="0.78"
            initial={reducedMotion ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
          />
          {/* Goal destination node */}
          <circle cx={pathPts[pathPts.length - 1].x} cy={pathPts[pathPts.length - 1].y} r="3.2" fill="#C4B5FD" />

          {/* Back Pawn — Cyan (Player 2) */}
          <motion.g
            animate={reducedMotion ? undefined : { y: [0, -2.5, 0] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <ellipse cx={p2.x} cy={p2.y + 2} rx="12" ry="6.5" fill="rgba(2,6,23,0.6)" />
            <ellipse cx={p2.x} cy={p2.y} rx="10.5" ry="5.5" fill="#0E7490" stroke="#A5F3FC" strokeWidth="1" />
            <path
              d={`M ${p2.x - 8} ${p2.y - 1} L ${p2.x - 5.5} ${p2.y - 17} L ${p2.x + 5.5} ${p2.y - 17} L ${p2.x + 8} ${p2.y - 1} Z`}
              fill={`url(#${id('pawn-cyan')})`}
            />
            <circle cx={p2.x} cy={p2.y - 20} r="7.5" fill={`url(#${id('pawn-cyan')})`} stroke="#ECFEFF" strokeWidth="1.2" />
          </motion.g>

          {/* 3D Cyan Vertical Barricade */}
          <motion.g
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.25 }}
          >
            <polygon points={wallCyan.front} fill="#0891B2" />
            <polygon points={wallCyan.side} fill="#0E7490" />
            <polygon points={wallCyan.top} fill={`url(#${id('wall-cyan-top')})`} stroke="#ECFEFF" strokeWidth="0.6" />
          </motion.g>

          {/* 3D Violet Horizontal Barricade */}
          <motion.g
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.15 }}
          >
            <polygon points={wallViolet.front} fill="#6D28D9" />
            <polygon points={wallViolet.side} fill="#4C1D95" />
            <polygon points={wallViolet.top} fill={`url(#${id('wall-violet-top')})`} stroke="#F5F3FF" strokeWidth="0.6" />
          </motion.g>

          {/* 3D Warm Amber Wooden/Metallic Barricade */}
          <motion.g
            initial={reducedMotion ? false : { opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.35 }}
          >
            <polygon points={wallAmber.front} fill="#B45309" />
            <polygon points={wallAmber.side} fill="#78350F" />
            <polygon points={wallAmber.top} fill={`url(#${id('wall-amber-top')})`} stroke="#FEF3C7" strokeWidth="0.6" />
          </motion.g>

          {/* Front Pawn — Violet (Player 1) */}
          <motion.g
            animate={reducedMotion ? undefined : { y: [0, 2.5, 0] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: 0.35 }}
          >
            <ellipse cx={p1.x} cy={p1.y + 2} rx="12.5" ry="6.8" fill="rgba(2,6,23,0.65)" />
            <ellipse cx={p1.x} cy={p1.y} rx="11" ry="5.8" fill="#5B21B6" stroke="#DDD6FE" strokeWidth="1" />
            <path
              d={`M ${p1.x - 8.5} ${p1.y - 1} L ${p1.x - 5.5} ${p1.y - 18} L ${p1.x + 5.5} ${p1.y - 18} L ${p1.x + 8.5} ${p1.y - 1} Z`}
              fill={`url(#${id('pawn-violet')})`}
            />
            <circle cx={p1.x} cy={p1.y - 21} r="8" fill={`url(#${id('pawn-violet')})`} stroke="#F5F3FF" strokeWidth="1.3" />
          </motion.g>
        </svg>

        {/* Minimal HUD caption strip */}
        {!compact && (
          <div className="mt-1 flex items-center justify-between px-3 text-[11px] font-medium text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8B5CF6]" />
              <span>Violet · 9×9 Grid</span>
            </span>
            <span className="font-mono-num text-[10px] tracking-wider text-slate-400 uppercase">
              10 Walls · Shortest Path
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
              <span>Cyan</span>
            </span>
          </div>
        )}
      </motion.div>
    </div>
  );
};
