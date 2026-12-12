import React from 'react';
import { motion } from 'framer-motion';

/**
 * Lightweight original SVG tactical board illustration for the Lobby 2.0 hero.
 * Depicts two pawns racing across a 5x5 tactical grid with glowing barricades.
 */
export const HeroBoardArt: React.FC = () => {
  const cells = Array.from({ length: 25 }, (_, i) => ({
    row: Math.floor(i / 5),
    col: i % 5,
  }));

  const cellSize = 36;
  const gap = 8;
  const pad = 16;
  const step = cellSize + gap;
  const size = pad * 2 + 5 * cellSize + 4 * gap;

  const cellCenter = (r: number, c: number) => ({
    x: pad + c * step + cellSize / 2,
    y: pad + r * step + cellSize / 2,
  });

  const p1 = cellCenter(3, 2);
  const p2 = cellCenter(1, 2);

  return (
    <div className="relative mx-auto w-full max-w-[260px] select-none" aria-hidden="true">
      <div
        className="rounded-xl border border-[var(--pc-border-strong)] bg-[#0C1220] p-2.5 shadow-xl"
        style={{
          boxShadow: '0 20px 44px -18px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255,255,255,0.05)',
        }}
      >
        <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full">
          <defs>
            <radialGradient id="hero-p1" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="55%" stopColor="#8B5CF6" />
              <stop offset="100%" stopColor="#5B21B6" />
            </radialGradient>
            <radialGradient id="hero-p2" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#A5F3FC" />
              <stop offset="55%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#0E7490" />
            </radialGradient>
          </defs>

          {/* Top & Bottom goal edge accent lines */}
          <line x1={pad} y1={8} x2={size - pad} y2={8} stroke="#8B5CF6" strokeWidth={2.5} strokeLinecap="round" opacity={0.75} />
          <line x1={pad} y1={size - 8} x2={size - pad} y2={size - 8} stroke="#22D3EE" strokeWidth={2.5} strokeLinecap="round" opacity={0.75} />

          {/* 5x5 tactical grid */}
          {cells.map(({ row, col }) => {
            const x = pad + col * step;
            const y = pad + row * step;
            const isTop = row === 0;
            const isBottom = row === 4;
            const fill = isTop
              ? 'rgba(139, 92, 246, 0.14)'
              : isBottom
              ? 'rgba(34, 211, 238, 0.13)'
              : '#162033';
            return (
              <rect
                key={`${row}-${col}`}
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={6}
                fill={fill}
                stroke="rgba(148,163,184,0.12)"
                strokeWidth={1}
              />
            );
          })}

          {/* Subtle shortest-path guide line for Player 1 */}
          <motion.path
            d={`M ${p1.x} ${p1.y} L ${cellCenter(3, 3).x} ${cellCenter(3, 3).y} L ${cellCenter(2, 3).x} ${cellCenter(2, 3).y} L ${cellCenter(1, 3).x} ${cellCenter(1, 3).y} L ${cellCenter(0, 3).x} ${cellCenter(0, 3).y}`}
            fill="none"
            stroke="#8B5CF6"
            strokeWidth={2}
            strokeDasharray="4 5"
            strokeLinecap="round"
            opacity={0.45}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
          />

          {/* Placed Horizontal Barricade */}
          <motion.rect
            x={pad + 1 * step}
            y={pad + 2 * step - gap + 1}
            width={cellSize * 2 + gap}
            height={gap - 2}
            rx={3}
            fill="#8B5CF6"
            initial={{ opacity: 0, scaleX: 0.6 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ duration: 0.55, delay: 0.25 }}
          />

          {/* Placed Vertical Barricade */}
          <motion.rect
            x={pad + 3 * step - gap + 1}
            y={pad + 1 * step}
            width={gap - 2}
            height={cellSize * 2 + gap}
            rx={3}
            fill="#22D3EE"
            initial={{ opacity: 0, scaleY: 0.6 }}
            animate={{ opacity: 1, scaleY: 1 }}
            transition={{ duration: 0.55, delay: 0.45 }}
          />

          {/* Player 2 Pawn (Cyan) */}
          <motion.g
            animate={{ y: [0, -2, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <circle cx={p2.x} cy={p2.y + 2} r={11.5} fill="rgba(0,0,0,0.45)" />
            <circle cx={p2.x} cy={p2.y} r={11} fill="url(#hero-p2)" stroke="#E0F2FE" strokeWidth={1.6} />
          </motion.g>

          {/* Player 1 Pawn (Violet) */}
          <motion.g
            animate={{ y: [0, 2, 0] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
          >
            <circle cx={p1.x} cy={p1.y + 2} r={11.5} fill="rgba(0,0,0,0.45)" />
            <circle cx={p1.x} cy={p1.y} r={11} fill="url(#hero-p1)" stroke="#F5F3FF" strokeWidth={1.6} />
          </motion.g>
        </svg>
      </div>
    </div>
  );
};
