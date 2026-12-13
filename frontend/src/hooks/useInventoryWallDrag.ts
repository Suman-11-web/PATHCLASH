import { useCallback, useEffect, useState } from 'react';
import type { ExternalWallDragState } from '../components/GameBoard';
import type { WallOrientation } from '../game-engine/types';

/**
 * Tracks a pointer drag initiated from a PlayerCard's explicit Horizontal or Vertical
 * barricade handles (or wall inventory bar) onto the GameBoard, supporting mouse, touch, and pen.
 */
export function useInventoryWallDrag(defaultOrientation: WallOrientation | null = null) {
  const [drag, setDrag] = useState<ExternalWallDragState | null>(null);

  const startWallDrag = useCallback(
    (e: React.PointerEvent, explicitOrientation?: WallOrientation) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic events in tests may not support pointer capture
      }
      setDrag({
        active: true,
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
        orientation: explicitOrientation ?? defaultOrientation ?? 'H',
        pointerType: e.pointerType,
        cancelled: false,
      });
    },
    [defaultOrientation]
  );

  const cancelWallDrag = useCallback(() => {
    setDrag(null);
  }, []);

  const rotateWallDrag = useCallback(() => {
    setDrag((prev) =>
      prev && prev.active
        ? { ...prev, orientation: prev.orientation === 'H' ? 'V' : 'H' }
        : prev
    );
  }, []);

  useEffect(() => {
    if (!drag?.active) return;

    const onMove = (ev: PointerEvent) => {
      setDrag((prev) => {
        if (!prev || !prev.active) return prev;
        if (prev.pointerId !== undefined && ev.pointerId !== prev.pointerId) return prev;
        return { ...prev, clientX: ev.clientX, clientY: ev.clientY };
      });
    };

    const onUp = (ev: PointerEvent) => {
      setDrag((prev) => {
        if (!prev || !prev.active) return null;
        if (prev.pointerId !== undefined && ev.pointerId !== prev.pointerId) return prev;
        return { ...prev, active: false, clientX: ev.clientX, clientY: ev.clientY, cancelled: false };
      });
    };

    const onCancel = () => {
      setDrag(null);
    };

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        setDrag((prev) =>
          prev && prev.active
            ? { ...prev, orientation: prev.orientation === 'H' ? 'V' : 'H' }
            : prev
        );
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        setDrag(null);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [drag?.active]);

  return {
    externalWallDrag: drag,
    startWallDrag,
    cancelWallDrag,
    rotateWallDrag,
  };
}
