import { useCallback, useEffect, useState } from 'react';
import type { ExternalWallDragState } from '../components/GameBoard';
import type { WallOrientation } from '../game-engine/types';

/**
 * Tracks a pointer drag initiated from a PlayerCard's wall inventory bar
 * onto the GameBoard, supporting both desktop mouse and mobile touch.
 */
export function useInventoryWallDrag(defaultOrientation: WallOrientation | null = null) {
  const [drag, setDrag] = useState<ExternalWallDragState | null>(null);

  const startWallDrag = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      setDrag({
        active: true,
        clientX: e.clientX,
        clientY: e.clientY,
        orientation: defaultOrientation,
        pointerType: e.pointerType,
      });
    },
    [defaultOrientation]
  );

  useEffect(() => {
    if (!drag?.active) return;

    const onMove = (ev: PointerEvent) => {
      setDrag((prev) =>
        prev ? { ...prev, clientX: ev.clientX, clientY: ev.clientY } : null
      );
    };
    const onUp = (ev: PointerEvent) => {
      setDrag((prev) =>
        prev
          ? { ...prev, active: false, clientX: ev.clientX, clientY: ev.clientY }
          : null
      );
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'r' || ev.key === 'R') {
        setDrag((prev) =>
          prev
            ? { ...prev, orientation: prev.orientation === 'H' ? 'V' : 'H' }
            : null
        );
      } else if (ev.key === 'Escape') {
        setDrag(null);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [drag?.active]);

  return { externalWallDrag: drag, startWallDrag, cancelWallDrag: () => setDrag(null) };
}
