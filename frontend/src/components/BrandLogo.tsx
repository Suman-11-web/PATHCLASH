import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  showTagline?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  showTagline = false,
  className = '',
}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={compact ? 30 : 36}
        height={compact ? 30 : 36}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="pc-grad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="36"
          height="36"
          rx="10"
          fill="#111827"
          stroke="url(#pc-grad)"
          strokeWidth="2"
        />
        {/* Stylized barricade walls */}
        <rect x="9" y="18" width="14" height="4" rx="2" fill="#F8FAFC" />
        <rect x="25" y="11" width="4" height="14" rx="2" fill="#22D3EE" />
        {/* Racing pawn nodes */}
        <circle cx="14" cy="11.5" r="3.2" fill="#8B5CF6" />
        <circle cx="18" cy="28.5" r="3.2" fill="#22D3EE" />
      </svg>

      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-lg font-extrabold tracking-tight text-[var(--pc-text)]">
            Path<span className="bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] bg-clip-text text-transparent">Clash</span>
          </span>
          {showTagline && (
            <span className="mt-0.5 text-[11px] font-medium tracking-wide text-[var(--pc-text-muted)]">
              Every move matters.
            </span>
          )}
        </div>
      )}
    </div>
  );
};
