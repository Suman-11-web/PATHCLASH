import React from 'react';

/**
 * Lightweight, original tactical SVG illustrations for PathClash mode showcases.
 * Pure vector assets — zero external image fetches, crisp at any DPR.
 */

export const RankedArenaArt: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 120 84"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <defs>
      <linearGradient id="rk-bg" x1="0" y1="0" x2="120" y2="84" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.08" />
      </linearGradient>
      <linearGradient id="rk-wall" x1="22" y1="42" x2="88" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#A78BFA" />
        <stop offset="100%" stopColor="#7C3AED" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="116" height="80" rx="12" fill="url(#rk-bg)" stroke="rgba(139,92,246,0.3)" />
    {/* Subtle 3x2 grid tiles */}
    {[0, 1, 2, 3].map((c) =>
      [0, 1].map((r) => (
        <rect
          key={`${c}-${r}`}
          x={14 + c * 24}
          y={14 + r * 32}
          width="18"
          height="22"
          rx="4"
          fill="#0E1525"
          stroke="rgba(148,163,184,0.16)"
        />
      ))
    )}
    {/* Tactical path arc */}
    <path
      d="M23 57 L47 57 L47 25 L95 25"
      stroke="#22D3EE"
      strokeWidth="2"
      strokeDasharray="3 4"
      strokeLinecap="round"
      opacity="0.7"
    />
    {/* Barricade */}
    <rect x="34" y="39" width="46" height="6" rx="3" fill="url(#rk-wall)" />
    {/* Pawns */}
    <circle cx="23" cy="57" r="7" fill="#8B5CF6" stroke="#F5F3FF" strokeWidth="1.5" />
    <circle cx="95" cy="25" r="7" fill="#22D3EE" stroke="#ECFEFF" strokeWidth="1.5" />
  </svg>
);

export const PathBotArt: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 120 84"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="2"
      y="2"
      width="116"
      height="80"
      rx="12"
      fill="rgba(34,211,238,0.08)"
      stroke="rgba(34,211,238,0.28)"
    />
    {/* Neural circuit paths */}
    <path d="M18 42 H38 M82 42 H102 M60 12 V24 M60 60 V72" stroke="#22D3EE" strokeWidth="1.6" opacity="0.45" />
    <circle cx="18" cy="42" r="3" fill="#22D3EE" opacity="0.65" />
    <circle cx="102" cy="42" r="3" fill="#8B5CF6" opacity="0.65" />
    {/* Central AI tactical core */}
    <rect x="38" y="22" width="44" height="40" rx="10" fill="#0E1525" stroke="#22D3EE" strokeWidth="1.5" />
    {/* Visor bar */}
    <rect x="46" y="34" width="28" height="8" rx="4" fill="#172133" stroke="rgba(34,211,238,0.4)" />
    <circle cx="54" cy="38" r="2.5" fill="#22D3EE" />
    <circle cx="66" cy="38" r="2.5" fill="#A78BFA" />
    {/* Skill tier bars */}
    <rect x="47" y="48" width="4" height="6" rx="1.5" fill="#34D399" />
    <rect x="54" y="46" width="4" height="8" rx="1.5" fill="#22D3EE" />
    <rect x="61" y="45" width="4" height="9" rx="1.5" fill="#8B5CF6" />
    <rect x="68" y="43" width="4" height="11" rx="1.5" fill="#FBBF24" />
  </svg>
);

export const FriendsArenaArt: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 120 84"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={className}
  >
    <rect
      x="2"
      y="2"
      width="116"
      height="80"
      rx="12"
      fill="rgba(52,211,153,0.08)"
      stroke="rgba(52,211,153,0.26)"
    />
    {/* Invite corridor */}
    <rect x="20" y="24" width="80" height="36" rx="9" fill="#0E1525" stroke="rgba(148,163,184,0.2)" />
    <path d="M44 42 H76" stroke="#34D399" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
    <circle cx="34" cy="42" r="8" fill="#8B5CF6" stroke="#F5F3FF" strokeWidth="1.5" />
    <circle cx="86" cy="42" r="8" fill="#34D399" stroke="#ECFDF5" strokeWidth="1.5" />
    {/* Room code chip hint */}
    <rect x="46" y="13" width="28" height="10" rx="5" fill="#172133" stroke="rgba(52,211,153,0.45)" />
    <circle cx="53" cy="18" r="1.4" fill="#34D399" />
    <rect x="57" y="16.8" width="12" height="2.4" rx="1.2" fill="#94A3B8" />
  </svg>
);

export const FourPlayerArenaArt: React.FC<{ className?: string }> = ({ className = '' }) => {
  const size = 180;
  const cells = 5;
  const pad = 22;
  const gap = 5;
  const cell = 23;
  const step = cell + gap;

  const center = (r: number, c: number) => ({
    x: pad + c * step + cell / 2,
    y: pad + r * step + cell / 2,
  });

  const south = center(4, 2);
  const north = center(0, 2);
  const west = center(2, 0);
  const east = center(2, 4);

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="4"
        y="4"
        width={size - 8}
        height={size - 8}
        rx="18"
        fill="#0B111E"
        stroke="rgba(148,163,184,0.22)"
        strokeWidth="1.5"
      />
      {/* Four goal-edge accents */}
      <line x1={pad} y1="13" x2={size - pad} y2="13" stroke="#8B5CF6" strokeWidth="3" strokeLinecap="round" />
      <line x1={pad} y1={size - 13} x2={size - pad} y2={size - 13} stroke="#22D3EE" strokeWidth="3" strokeLinecap="round" />
      <line x1="13" y1={pad} x2="13" y2={size - pad} stroke="#F472B6" strokeWidth="3" strokeLinecap="round" />
      <line x1={size - 13} y1={pad} x2={size - 13} y2={size - pad} stroke="#FBBF24" strokeWidth="3" strokeLinecap="round" />

      {/* 5x5 miniature 4-edge tactical board */}
      {Array.from({ length: cells * cells }, (_, idx) => {
        const r = Math.floor(idx / cells);
        const c = idx % cells;
        return (
          <rect
            key={`${r}-${c}`}
            x={pad + c * step}
            y={pad + r * step}
            width={cell}
            height={cell}
            rx="5"
            fill={r === 2 && c === 2 ? 'rgba(139,92,246,0.16)' : '#152033'}
            stroke="rgba(148,163,184,0.14)"
          />
        );
      })}

      {/* Strategic cross barricades */}
      <rect x={pad + 1 * step} y={pad + 2 * step - gap + 0.5} width={cell * 2 + gap} height={gap - 1} rx="2" fill="#8B5CF6" />
      <rect x={pad + 3 * step - gap + 0.5} y={pad + 2 * step} width={gap - 1} height={cell * 2 + gap} rx="2" fill="#FBBF24" />
      <rect x={pad + 2 * step - gap + 0.5} y={pad + 0 * step} width={gap - 1} height={cell * 2 + gap} rx="2" fill="#22D3EE" />

      {/* Four colored pawns */}
      <circle cx={south.x} cy={south.y} r="7.5" fill="#8B5CF6" stroke="#F5F3FF" strokeWidth="1.6" />
      <circle cx={north.x} cy={north.y} r="7.5" fill="#22D3EE" stroke="#ECFEFF" strokeWidth="1.6" />
      <circle cx={west.x} cy={west.y} r="7.5" fill="#FBBF24" stroke="#FFFBEB" strokeWidth="1.6" />
      <circle cx={east.x} cy={east.y} r="7.5" fill="#EC4899" stroke="#FDF2F8" strokeWidth="1.6" />
    </svg>
  );
};
