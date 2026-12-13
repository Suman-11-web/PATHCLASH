import React from 'react';
import type { ExternalWallDragState } from './GameBoard';

interface FloatingWallGhostProps {
  drag: ExternalWallDragState | null;
  color: string;
}

/**
 * Floating pointer-following barricade ghost shown while dragging a wall
 * from the inventory onto the game board (pointer-events-none so it never blocks hit-testing).
 */
export const FloatingWallGhost: React.FC<FloatingWallGhostProps> = ({ drag, color }) => {
  if (!drag?.active) return null;
  const orientation = drag.orientation ?? 'H';
  const isTouch = drag.pointerType === 'touch';
  const yOffset = isTouch ? -40 : 0;

  return (
    <div
      data-testid="floating-wall-ghost"
      data-orientation={orientation}
      className="pointer-events-none fixed top-0 left-0 z-50 will-change-transform"
      style={{
        transform: `translate3d(${drag.clientX}px, ${drag.clientY + yOffset}px, 0) translate(-50%, -50%)`,
      }}
    >
      <div
        className="rounded-full border border-white/80 shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
        style={{
          width: orientation === 'H' ? 76 : 14,
          height: orientation === 'H' ? 14 : 76,
          backgroundColor: color,
          opacity: 0.92,
        }}
      />
    </div>
  );
};
