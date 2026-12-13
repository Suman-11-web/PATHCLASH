import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExternalWallDragState } from '../components/GameBoard';
import type { WallOrientation } from '../game-engine/types';

interface PendingPointer {
  pointerId: number;
  startX: number;
  startY: number;
  orientation: WallOrientation;
  pointerType: string;
  activated: boolean;
}

interface UseInventoryWallDragOptions {
  defaultOrientation?: WallOrientation | null;
  disabled?: boolean;
  onTapOrientation?: (orientation: WallOrientation) => void;
}

/**
 * Unified Pointer Events handler for the two primary wall controls (Horizontal & Vertical).
 * Distinguishes an intentional tap (select orientation for tap-to-place) from an intentional
 * drag-and-drop (movement past threshold) using requestAnimationFrame throttling and safe
 * cancellation on pointercancel, resize, orientationchange, blur, Escape, or turn change.
 */
export function useInventoryWallDrag(
  optionsOrOrientation: WallOrientation | null | UseInventoryWallDragOptions = null
) {
  const opts: UseInventoryWallDragOptions =
    optionsOrOrientation && typeof optionsOrOrientation === 'object'
      ? optionsOrOrientation
      : { defaultOrientation: optionsOrOrientation };

  const defaultOrientation = opts.defaultOrientation ?? null;
  const disabled = Boolean(opts.disabled);

  const [drag, setDrag] = useState<ExternalWallDragState | null>(null);
  const pendingRef = useRef<PendingPointer | null>(null);
  const rafRef = useRef<number | null>(null);
  const latestCoordsRef = useRef<{ x: number; y: number } | null>(null);
  const onTapRef = useRef(opts.onTapOrientation);
  onTapRef.current = opts.onTapOrientation;

  const clearPendingAndDrag = useCallback(() => {
    pendingRef.current = null;
    latestCoordsRef.current = null;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setDrag(null);
  }, []);

  // Cancel any active drag whenever interaction becomes disabled (turn change, match end, etc.)
  useEffect(() => {
    if (disabled) {
      clearPendingAndDrag();
    }
  }, [disabled, clearPendingAndDrag]);

  const startWallDrag = useCallback(
    (e: React.PointerEvent, explicitOrientation?: WallOrientation) => {
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // Synthetic events in tests may not support pointer capture
      }
      const orientation = explicitOrientation ?? defaultOrientation ?? 'H';
      pendingRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        orientation,
        pointerType: e.pointerType,
        activated: false,
      };
    },
    [disabled, defaultOrientation]
  );

  const cancelWallDrag = useCallback(() => {
    clearPendingAndDrag();
  }, [clearPendingAndDrag]);

  const rotateWallDrag = useCallback(() => {
    if (pendingRef.current) {
      pendingRef.current.orientation = pendingRef.current.orientation === 'H' ? 'V' : 'H';
    }
    setDrag((prev) =>
      prev && prev.active
        ? { ...prev, orientation: prev.orientation === 'H' ? 'V' : 'H' }
        : prev
    );
  }, []);

  useEffect(() => {
    const flushCoords = () => {
      rafRef.current = null;
      const coords = latestCoordsRef.current;
      const pending = pendingRef.current;
      if (!coords || !pending || !pending.activated) return;
      setDrag((prev) => {
        if (!prev || !prev.active) return prev;
        if (prev.pointerId !== undefined && pending.pointerId !== prev.pointerId) return prev;
        return { ...prev, clientX: coords.x, clientY: coords.y };
      });
    };

    const onMove = (ev: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending || ev.pointerId !== pending.pointerId) return;

      const dist = Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY);
      const threshold = pending.pointerType === 'touch' ? 10 : 6;

      if (!pending.activated) {
        if (dist < threshold) return;
        pending.activated = true;
        setDrag({
          active: true,
          pointerId: pending.pointerId,
          clientX: ev.clientX,
          clientY: ev.clientY,
          orientation: pending.orientation,
          pointerType: pending.pointerType,
          cancelled: false,
        });
        return;
      }

      latestCoordsRef.current = { x: ev.clientX, y: ev.clientY };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flushCoords);
      }
    };

    const onUp = (ev: PointerEvent) => {
      const pending = pendingRef.current;
      if (!pending || ev.pointerId !== pending.pointerId) return;

      const wasActivated = pending.activated;
      const orientation = pending.orientation;
      const pointerType = pending.pointerType;
      const pointerId = pending.pointerId;
      pendingRef.current = null;
      latestCoordsRef.current = null;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (!wasActivated) {
        // Intentional tap below drag threshold -> toggle wall orientation
        onTapRef.current?.(orientation);
        return;
      }

      setDrag({
        active: false,
        pointerId,
        clientX: ev.clientX,
        clientY: ev.clientY,
        orientation,
        pointerType,
        cancelled: false,
      });
    };

    const onCancel = () => {
      if (pendingRef.current || drag?.active) {
        clearPendingAndDrag();
      }
    };

    const onKey = (ev: KeyboardEvent) => {
      if (!pendingRef.current?.activated && !drag?.active) return;
      if (ev.key === 'r' || ev.key === 'R') {
        ev.preventDefault();
        rotateWallDrag();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        clearPendingAndDrag();
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', onCancel);
    window.addEventListener('resize', onCancel);
    window.addEventListener('orientationchange', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', onCancel);
      window.removeEventListener('resize', onCancel);
      window.removeEventListener('orientationchange', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [drag?.active, clearPendingAndDrag, rotateWallDrag]);

  return {
    externalWallDrag: drag,
    startWallDrag,
    cancelWallDrag,
    rotateWallDrag,
  };
}
