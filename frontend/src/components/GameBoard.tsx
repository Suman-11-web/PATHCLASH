import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  findShortestPath,
  getLegalPawnMoves,
  validateWallPlacement,
} from '../game-engine';
import {
  BOARD_CELL,
  BOARD_GAP,
  BOARD_PAD,
  BOARD_STEP,
  clientToSvgPoint,
  getBoardViewSize,
  hitTestBoardPoint,
  snapSvgPointToWall,
  svgPointToCell,
  toVisualCol,
  toVisualRow,
  toVisualWallCol,
  toVisualWallRow,
  type WallAnchor,
} from '../game-engine/boardGeometry';
import type { GameState, MoveAction, Position, WallOrientation } from '../game-engine/types';
import { BOARD_THEMES } from '../themes/boardThemes';
import {
  PAWN_COLOR_PRESETS,
  useSettingsStore,
  type BoardVisualConfig,
  type PawnShapeId,
} from '../stores/useSettingsStore';
import type { InputMode } from '../stores/useGameStore';

export type BoardInteractionState =
  | 'IDLE'
  | 'PAWN_SELECTED'
  | 'PAWN_DRAGGING'
  | 'WALL_HOVER'
  | 'WALL_DRAGGING'
  | 'WALL_PENDING_CONFIRMATION'
  | 'MOVE_SUBMITTING'
  | 'MOVE_REJECTED';

export interface ExternalWallDragState {
  active: boolean;
  pointerId?: number;
  clientX: number;
  clientY: number;
  orientation: WallOrientation | null;
  pointerType: string;
  cancelled?: boolean;
}

interface GameBoardProps {
  game: GameState;
  inputMode: InputMode;
  pendingWall: WallAnchor | null;
  onMove: (action: MoveAction) => void;
  onSelectPendingWall: (wall: WallAnchor | null) => void;
  onSetInputMode?: (mode: InputMode) => void;
  onUndo?: () => void;
  disabled?: boolean;
  isSubmitting?: boolean;
  rotated?: boolean;
  errorNonce?: number;
  highlightShortestPath?: boolean;
  previewOverride?: Partial<BoardVisualConfig>;
  /** Optional external barricade drag initiated from PlayerCard wall inventory */
  externalWallDrag?: ExternalWallDragState | null;
  /** Called with snapped wall when an external barricade drag releases over the board */
  onExternalWallDrop?: (wall: WallAnchor | null, isTouch: boolean) => void;
  /** Controls which ply was last animated so repeated polls never replay animations */
  animatePly?: number;
  /** Optional max-width CSS class override for responsive desktop/mobile scaling */
  className?: string;
}

const EXTRA_4P_COLORS = ['#F59E0B', '#EC4899'];

function triggerHaptic(pattern: number | number[], enabled: boolean) {
  if (!enabled || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported environments
  }
}

function renderPawnGlyph(shape: PawnShapeId, fill: string, stroke: string, lifted = false) {
  const shadow = lifted
    ? 'drop-shadow(0 10px 14px rgba(0,0,0,0.6))'
    : 'drop-shadow(0 4px 8px rgba(0,0,0,0.45))';
  switch (shape) {
    case 'diamond':
      return (
        <>
          <polygon
            points="0,-19 18,0 0,19 -18,0"
            fill={fill}
            stroke={stroke}
            strokeWidth={2.5}
            style={{ filter: shadow }}
          />
          <polygon points="0,-10 7,0 0,10 -7,0" fill="#FFFFFF" opacity={0.22} />
        </>
      );
    case 'hexagon':
      return (
        <>
          <polygon
            points="0,-18 16,-9 16,9 0,18 -16,9 -16,-9"
            fill={fill}
            stroke={stroke}
            strokeWidth={2.5}
            style={{ filter: shadow }}
          />
          <circle cx={0} cy={0} r={5} fill="#FFFFFF" opacity={0.28} />
        </>
      );
    case 'crown':
      return (
        <>
          <circle
            cx={0}
            cy={0}
            r={16.5}
            fill={fill}
            stroke={stroke}
            strokeWidth={2.5}
            style={{ filter: shadow }}
          />
          <path
            d="M-8,6 L-9,-4 L-3,1 L0,-7 L3,1 L9,-4 L8,6 Z"
            fill="#F8FAFC"
            opacity={0.9}
          />
        </>
      );
    case 'orb':
    default:
      return (
        <>
          <circle
            cx={0}
            cy={0}
            r={16.5}
            fill={fill}
            stroke={stroke}
            strokeWidth={2.5}
            style={{ filter: shadow }}
          />
          <circle cx={-4.5} cy={-4.5} r={4} fill="#FFFFFF" opacity={0.35} />
        </>
      );
  }
}

interface PawnDragState {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  svgX: number;
  svgY: number;
  moved: boolean;
  hoveredCell: Position | null;
}

const GameBoardInner: React.FC<GameBoardProps> = ({
  game,
  inputMode,
  pendingWall,
  onMove,
  onSelectPendingWall,
  onSetInputMode,
  onUndo,
  disabled = false,
  isSubmitting = false,
  rotated = false,
  errorNonce = 0,
  highlightShortestPath = false,
  previewOverride,
  externalWallDrag = null,
  onExternalWallDrop,
  animatePly,
  className = 'max-w-[min(680px,calc(100vh-120px))]',
}) => {
  const storeBoardTheme = useSettingsStore((s) => s.boardTheme);
  const storePawnShape = useSettingsStore((s) => s.pawnShape);
  const storePawnColorPreset = useSettingsStore((s) => s.pawnColorPreset);
  const storeWallDesign = useSettingsStore((s) => s.wallDesign);
  const storeBoardTexture = useSettingsStore((s) => s.boardTexture);
  const storeHighContrast = useSettingsStore((s) => s.highContrast);
  const storeAnim = useSettingsStore((s) => s.animationIntensity);
  const storeReducedMotion = useSettingsStore((s) => s.reducedMotion);

  const boardThemeId = previewOverride?.boardTheme ?? storeBoardTheme;
  const pawnShape = previewOverride?.pawnShape ?? storePawnShape;
  const pawnColorPreset = previewOverride?.pawnColorPreset ?? storePawnColorPreset;
  const wallDesign = previewOverride?.wallDesign ?? storeWallDesign;
  const boardTexture = previewOverride?.boardTexture ?? storeBoardTexture;
  const highContrast = previewOverride?.highContrast ?? storeHighContrast;
  const animIntensity = previewOverride?.animationIntensity ?? storeAnim;
  const noMotion = storeReducedMotion || animIntensity === 'off';

  const theme = BOARD_THEMES[boardThemeId];
  const presetColors = PAWN_COLOR_PRESETS[pawnColorPreset].colors;
  const playerColors = useMemo(
    () => [
      presetColors ? presetColors[0] : theme.p1Color,
      presetColors ? presetColors[1] : theme.p2Color,
      presetColors ? presetColors[2] : EXTRA_4P_COLORS[0],
      presetColors ? presetColors[3] : EXTRA_4P_COLORS[1],
    ],
    [presetColors, theme.p1Color, theme.p2Color]
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const lastSubmitRef = useRef<{ ply: number; at: number }>({ ply: -1, at: 0 });
  const prevExternalActiveRef = useRef(false);
  const lastExternalWallRef = useRef<WallAnchor | null>(null);

  const [hoveredWall, setHoveredWall] = useState<WallAnchor | null>(null);
  const [hoveredCell, setHoveredCell] = useState<Position | null>(null);
  const [pawnDrag, setPawnDrag] = useState<PawnDragState | null>(null);
  const [touchWallDrag, setTouchWallDrag] = useState<{
    pointerId: number;
    wall: WallAnchor | null;
  } | null>(null);
  const [kbCursor, setKbCursor] = useState<Position | null>(null);
  const [shaking, setShaking] = useState(false);
  const lastSeenPlyRef = useRef<number>(game.ply);
  const [newlyAnimatedPly, setNewlyAnimatedPly] = useState<number>(-1);

  const N = game.boardSize;
  const isFourPlayer = game.players.length === 4;
  const boardInner = N * BOARD_CELL + (N - 1) * BOARD_GAP;
  const viewSize = getBoardViewSize(N);
  const isInteractive = !disabled && !isSubmitting && game.status === 'playing';
  const currentPlayer = game.players[game.currentPlayerIndex];
  const currentPlayerWalls = currentPlayer?.wallsRemaining ?? 0;
  const activePlayerColor = playerColors[game.currentPlayerIndex] ?? theme.p1Color;

  // Track animate-once ply transitions so repeated polls never replay animations
  useEffect(() => {
    const targetPly = animatePly ?? game.ply;
    if (targetPly > lastSeenPlyRef.current) {
      lastSeenPlyRef.current = targetPly;
      setNewlyAnimatedPly(targetPly);
    } else if (targetPly < lastSeenPlyRef.current) {
      lastSeenPlyRef.current = targetPly;
      setNewlyAnimatedPly(-1);
    }
  }, [game.ply, animatePly]);

  // Clear ALL stale previews & transient drag state whenever turn, ply, mode, rotation, or status changes
  useEffect(() => {
    if (svgRef.current) {
      if (pawnDrag) {
        try {
          svgRef.current.releasePointerCapture(pawnDrag.pointerId);
        } catch {
          // ignore if not captured
        }
      }
      if (touchWallDrag) {
        try {
          svgRef.current.releasePointerCapture(touchWallDrag.pointerId);
        } catch {
          // ignore if not captured
        }
      }
    }
    setHoveredWall(null);
    setHoveredCell(null);
    setPawnDrag(null);
    setTouchWallDrag(null);
  }, [game.ply, game.currentPlayerIndex, game.status, inputMode, rotated, disabled, isSubmitting]);

  // Window blur cleanup so no pointer drag or preview can ever get stuck
  useEffect(() => {
    const onBlur = () => {
      setHoveredWall(null);
      setHoveredCell(null);
      setPawnDrag(null);
      setTouchWallDrag(null);
    };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  useEffect(() => {
    if (errorNonce > 0 && !noMotion) {
      setShaking(true);
      triggerHaptic([18, 30, 18], !noMotion);
      const t = setTimeout(() => setShaking(false), 300);
      return () => clearTimeout(t);
    }
  }, [errorNonce, noMotion]);

  // Guarded move submit to prevent rapid double-click / double-tap duplicate submissions
  const safeSubmitMove = useCallback(
    (action: MoveAction) => {
      if (!isInteractive) return;
      const now = performance.now();
      if (lastSubmitRef.current.ply === game.ply && now - lastSubmitRef.current.at < 350) {
        return;
      }
      lastSubmitRef.current = { ply: game.ply, at: now };
      setHoveredWall(null);
      setPawnDrag(null);
      setTouchWallDrag(null);
      triggerHaptic(10, !noMotion);
      onMove(action);
    },
    [isInteractive, game.ply, noMotion, onMove]
  );

  // Track external barricade drag from PlayerCard wall inventory
  const externalSnappedWall = useMemo<WallAnchor | null>(() => {
    if (!externalWallDrag?.active || !isInteractive || currentPlayerWalls <= 0 || !svgRef.current) {
      return null;
    }
    const isTouch = externalWallDrag.pointerType === 'touch';
    const svgPt = clientToSvgPoint(
      svgRef.current,
      externalWallDrag.clientX,
      externalWallDrag.clientY,
      N
    );
    // Float preview slightly above finger on touch so player sees exact wall placement
    const adjustedY = isTouch ? svgPt.y - 34 : svgPt.y;
    return snapSvgPointToWall(svgPt.x, adjustedY, N, rotated, externalWallDrag.orientation);
  }, [externalWallDrag, isInteractive, currentPlayerWalls, N, rotated]);

  useEffect(() => {
    if (externalWallDrag?.active) {
      lastExternalWallRef.current = externalSnappedWall;
    }
    if (prevExternalActiveRef.current && !externalWallDrag?.active) {
      const dropped = lastExternalWallRef.current;
      lastExternalWallRef.current = null;
      if (dropped && onExternalWallDrop && externalWallDrag && !externalWallDrag.cancelled) {
        onExternalWallDrop(dropped, externalWallDrag.pointerType === 'touch');
      }
    }
    prevExternalActiveRef.current = Boolean(externalWallDrag?.active);
  }, [externalWallDrag, externalSnappedWall, onExternalWallDrop]);

  const legalPawnMoves = useMemo(
    () => (isInteractive ? getLegalPawnMoves(game) : []),
    [game, isInteractive]
  );

  const legalPawnSet = useMemo(() => {
    const s = new Set<string>();
    for (const m of legalPawnMoves) s.add(`${m.row},${m.col}`);
    return s;
  }, [legalPawnMoves]);

  const lastMove = game.moveHistory[game.moveHistory.length - 1] ?? null;

  const shortestPaths = useMemo(() => {
    if (!highlightShortestPath) return [];
    return game.players
      .filter((p) => !p.eliminated)
      .map((p) => ({
        playerId: p.id,
        color: playerColors[p.id] ?? theme.p1Color,
        path: findShortestPath(p.position, p.goalEdge, game.boardSize, game.walls).path,
      }));
  }, [highlightShortestPath, game.players, game.boardSize, game.walls, playerColors, theme.p1Color]);

  const cellX = (c: number) => BOARD_PAD + toVisualCol(c, N, rotated) * BOARD_STEP;
  const cellY = (r: number) => BOARD_PAD + toVisualRow(r, N, rotated) * BOARD_STEP;

  const forcedOrientation: WallOrientation | null =
    inputMode === 'wall_H' ? 'H' : inputMode === 'wall_V' ? 'V' : null;

  // Priority: active drag > touch wall drag > pendingWall > hoveredWall
  const activePreview: WallAnchor | null = isInteractive
    ? externalSnappedWall ?? touchWallDrag?.wall ?? pendingWall ?? hoveredWall
    : null;

  const previewValidation = useMemo(() => {
    if (!activePreview || !isInteractive || currentPlayerWalls <= 0) return null;
    return validateWallPlacement(game, activePreview);
  }, [activePreview, game, isInteractive, currentPlayerWalls]);

  // Global keyboard shortcuts (H, V, R, Escape, U, Arrow keys)
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isInteractive) return;

    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      if (currentPlayerWalls > 0) {
        onSetInputMode?.(inputMode === 'wall_H' ? 'pawn' : 'wall_H');
      }
      return;
    }
    if (e.key === 'v' || e.key === 'V') {
      e.preventDefault();
      if (currentPlayerWalls > 0) {
        onSetInputMode?.(inputMode === 'wall_V' ? 'pawn' : 'wall_V');
      }
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      if (currentPlayerWalls > 0) {
        if (pendingWall) {
          onSelectPendingWall({
            ...pendingWall,
            orientation: pendingWall.orientation === 'H' ? 'V' : 'H',
          });
        }
        if (inputMode === 'wall_H') onSetInputMode?.('wall_V');
        else if (inputMode === 'wall_V') onSetInputMode?.('wall_H');
        else if (hoveredWall) {
          setHoveredWall({
            ...hoveredWall,
            orientation: hoveredWall.orientation === 'H' ? 'V' : 'H',
          });
        } else {
          onSetInputMode?.('wall_H');
        }
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setHoveredWall(null);
      setPawnDrag(null);
      setTouchWallDrag(null);
      onSelectPendingWall(null);
      onSetInputMode?.('pawn');
      setKbCursor(null);
      return;
    }
    if ((e.key === 'u' || e.key === 'U') && onUndo) {
      e.preventDefault();
      onUndo();
      return;
    }

    const dirMap: Record<string, [number, number]> = {
      ArrowUp: rotated ? [1, 0] : [-1, 0],
      ArrowDown: rotated ? [-1, 0] : [1, 0],
      ArrowLeft: rotated ? [0, 1] : [0, -1],
      ArrowRight: rotated ? [0, -1] : [0, 1],
    };

    if (dirMap[e.key]) {
      e.preventDefault();
      const [dr, dc] = dirMap[e.key];
      const maxIdx = inputMode === 'pawn' ? N - 1 : N - 2;
      const base = kbCursor ?? currentPlayer.position;
      const nr = Math.max(0, Math.min(maxIdx, base.row + dr));
      const nc = Math.max(0, Math.min(maxIdx, base.col + dc));
      setKbCursor({ row: nr, col: nc });
      if (inputMode !== 'pawn') {
        const orientation: WallOrientation = inputMode === 'wall_H' ? 'H' : 'V';
        onSelectPendingWall({ row: nr, col: nc, orientation });
      }
      return;
    }

    if ((e.key === 'Enter' || e.key === ' ') && kbCursor) {
      e.preventDefault();
      if (inputMode === 'pawn') {
        safeSubmitMove({ type: 'pawn', to: kbCursor });
      } else {
        const orientation: WallOrientation = inputMode === 'wall_H' ? 'H' : 'V';
        safeSubmitMove({ type: 'wall', wall: { row: kbCursor.row, col: kbCursor.col, orientation } });
      }
    }
  };

  // Unified SVG Pointer Handlers
  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isInteractive || !svgRef.current) {
      if (hoveredWall) setHoveredWall(null);
      return;
    }

    const svgPt = clientToSvgPoint(svgRef.current, e.clientX, e.clientY, N);

    // 1. Active pawn drag
    if (pawnDrag && e.pointerId === pawnDrag.pointerId) {
      const dist = Math.hypot(e.clientX - pawnDrag.startClientX, e.clientY - pawnDrag.startClientY);
      const cell = svgPointToCell(svgPt.x, svgPt.y, N, rotated);
      setPawnDrag((prev) =>
        prev
          ? {
              ...prev,
              svgX: svgPt.x,
              svgY: svgPt.y,
              moved: prev.moved || dist > 7,
              hoveredCell: cell,
            }
          : null
      );
      return;
    }

    // 2. Active touch wall drag (in wall_H / wall_V mode)
    if (touchWallDrag && e.pointerId === touchWallDrag.pointerId) {
      const adjustedY = e.pointerType === 'touch' ? svgPt.y - 34 : svgPt.y;
      const snapped = snapSvgPointToWall(svgPt.x, adjustedY, N, rotated, forcedOrientation);
      setTouchWallDrag({ pointerId: e.pointerId, wall: snapped });
      return;
    }

    // 3. Desktop hover hit-testing (mouse/pen only)
    if (e.pointerType === 'touch') return;

    const hit = hitTestBoardPoint(svgPt.x, svgPt.y, N, rotated, {
      forcedOrientation,
      isTouch: false,
    });

    if (hit.kind === 'wall' && currentPlayerWalls > 0) {
      setHoveredCell(null);
      setHoveredWall((prev) =>
        prev &&
        prev.row === hit.wall.row &&
        prev.col === hit.wall.col &&
        prev.orientation === hit.wall.orientation
          ? prev
          : hit.wall
      );
    } else if (hit.kind === 'cell') {
      // STRICT: Never display barricade preview over ordinary cell centers
      if (hoveredWall) setHoveredWall(null);
      setHoveredCell({ row: hit.row, col: hit.col });
    } else {
      if (hoveredWall) setHoveredWall(null);
      if (hoveredCell) setHoveredCell(null);
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isInteractive || !svgRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const svgPt = clientToSvgPoint(svgRef.current, e.clientX, e.clientY, N);
    const isTouch = e.pointerType === 'touch';

    // Check if grabbing the active player's pawn for drag-and-drop
    if (inputMode === 'pawn' && currentPlayer) {
      const pawnCx = cellX(currentPlayer.position.col) + BOARD_CELL / 2;
      const pawnCy = cellY(currentPlayer.position.row) + BOARD_CELL / 2;
      const distToPawn = Math.hypot(svgPt.x - pawnCx, svgPt.y - pawnCy);
      if (distToPawn <= (isTouch ? 28 : 24)) {
        try {
          svgRef.current.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic test events
        }
        setHoveredWall(null);
        setPawnDrag({
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          svgX: svgPt.x,
          svgY: svgPt.y,
          moved: false,
          hoveredCell: currentPlayer.position,
        });
        return;
      }
    }

    // In explicit wall mode on touch, allow smooth drag-to-position with floating preview
    if (inputMode !== 'pawn' && currentPlayerWalls > 0 && isTouch) {
      const adjustedY = svgPt.y - 34;
      const snapped = snapSvgPointToWall(svgPt.x, adjustedY, N, rotated, forcedOrientation);
      if (snapped) {
        try {
          svgRef.current.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        setTouchWallDrag({ pointerId: e.pointerId, wall: snapped });
      }
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isInteractive || !svgRef.current) return;

    // 1. Finish pawn drag
    if (pawnDrag && e.pointerId === pawnDrag.pointerId) {
      const wasMoved = pawnDrag.moved;
      const dropTarget = pawnDrag.hoveredCell;
      setPawnDrag(null);
      try {
        svgRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (wasMoved && dropTarget) {
        if (legalPawnSet.has(`${dropTarget.row},${dropTarget.col}`)) {
          safeSubmitMove({ type: 'pawn', to: dropTarget });
        } else {
          // Invalid drop -> pawn smoothly springs back to its original position
          triggerHaptic(15, !noMotion);
        }
      }
      return;
    }

    // 2. Finish touch wall drag -> stage pendingWall for explicit Rotate/Confirm/Cancel
    if (touchWallDrag && e.pointerId === touchWallDrag.pointerId) {
      const wall = touchWallDrag.wall;
      setTouchWallDrag(null);
      try {
        svgRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (wall) {
        onSelectPendingWall(wall);
        triggerHaptic(8, !noMotion);
      }
      return;
    }

    // 3. Regular click / tap interaction
    const svgPt = clientToSvgPoint(svgRef.current, e.clientX, e.clientY, N);
    const isTouch = e.pointerType === 'touch';
    const hit = hitTestBoardPoint(svgPt.x, svgPt.y, N, rotated, {
      forcedOrientation,
      isTouch,
    });

    if (hit.kind === 'wall' && currentPlayerWalls > 0) {
      if (isTouch || inputMode !== 'pawn') {
        if (
          pendingWall &&
          pendingWall.row === hit.wall.row &&
          pendingWall.col === hit.wall.col &&
          pendingWall.orientation === hit.wall.orientation
        ) {
          safeSubmitMove({ type: 'wall', wall: hit.wall });
        } else {
          onSelectPendingWall(hit.wall);
        }
      } else {
        safeSubmitMove({ type: 'wall', wall: hit.wall });
      }
      return;
    }

    if (hit.kind === 'cell') {
      if (inputMode === 'pawn') {
        if (legalPawnSet.has(`${hit.row},${hit.col}`)) {
          safeSubmitMove({ type: 'pawn', to: { row: hit.row, col: hit.col } });
        }
      } else if (!isTouch && currentPlayerWalls > 0) {
        // In explicit desktop wall mode, snap only if clicking near a valid anchor
        const snapped = snapSvgPointToWall(svgPt.x, svgPt.y, N, rotated, forcedOrientation);
        if (snapped) {
          if (
            pendingWall &&
            pendingWall.row === snapped.row &&
            pendingWall.col === snapped.col &&
            pendingWall.orientation === snapped.orientation
          ) {
            safeSubmitMove({ type: 'wall', wall: snapped });
          } else {
            onSelectPendingWall(snapped);
          }
        }
      }
    }
  };

  const handleSvgPointerCancel = () => {
    setPawnDrag(null);
    setTouchWallDrag(null);
    setHoveredWall(null);
  };

  const handleSvgPointerLeave = () => {
    if (!pawnDrag && !touchWallDrag) {
      setHoveredWall(null);
      setHoveredCell(null);
    }
  };

  const renderWallRect = (
    row: number,
    col: number,
    orientation: WallOrientation,
    fill: string,
    stroke: string,
    opacity = 1,
    glow = false,
    animatePop = false
  ) => {
    const vr = toVisualWallRow(row, N, rotated);
    const vc = toVisualWallCol(col, N, rotated);
    const thickness = wallDesign === 'minimal' ? BOARD_GAP - 5 : BOARD_GAP - 2;
    const rx = wallDesign === 'beveled' ? 2 : thickness / 2;
    const offset = (BOARD_GAP - thickness) / 2;
    const effectiveStroke =
      wallDesign === 'laser' ? '#22D3EE' : highContrast ? '#FFFFFF' : stroke;
    const effectiveFilter =
      glow || wallDesign === 'laser'
        ? `drop-shadow(0 0 ${wallDesign === 'laser' ? '9px rgba(34,211,238,0.8)' : '7px rgba(139,92,246,0.65)'})`
        : undefined;

    const x =
      orientation === 'H'
        ? BOARD_PAD + vc * BOARD_STEP
        : BOARD_PAD + vc * BOARD_STEP + BOARD_CELL + offset;
    const y =
      orientation === 'H'
        ? BOARD_PAD + vr * BOARD_STEP + BOARD_CELL + offset
        : BOARD_PAD + vr * BOARD_STEP;
    const width = orientation === 'H' ? BOARD_CELL * 2 + BOARD_GAP : thickness;
    const height = orientation === 'H' ? thickness : BOARD_CELL * 2 + BOARD_GAP;

    const Wrapper = animatePop && !noMotion ? motion.g : 'g';
    const animProps =
      animatePop && !noMotion
        ? {
            initial: { opacity: 0.35, scale: 0.92 },
            animate: { opacity, scale: 1 },
            transition: { duration: 0.16, ease: 'easeOut' as const },
            style: { transformOrigin: `${x + width / 2}px ${y + height / 2}px` },
          }
        : { opacity };

    return (
      <Wrapper {...animProps}>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={rx}
          fill={fill}
          stroke={effectiveStroke}
          strokeWidth={glow || highContrast ? 2 : 1}
          style={effectiveFilter ? { filter: effectiveFilter } : undefined}
        />
        {wallDesign === 'beveled' &&
          (orientation === 'H' ? (
            <line
              x1={x + 4}
              y1={y + 2}
              x2={x + width - 4}
              y2={y + 2}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              opacity={0.45}
            />
          ) : (
            <line
              x1={x + 2}
              y1={y + 4}
              x2={x + 2}
              y2={y + height - 4}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              opacity={0.45}
            />
          ))}
      </Wrapper>
    );
  };

  // Determine cursor style cleanly based on current interaction state
  const boardCursorClass = useMemo(() => {
    if (!isInteractive) return 'cursor-default';
    if (pawnDrag?.moved) return 'cursor-grabbing';
    if (activePreview && previewValidation) {
      return previewValidation.valid ? 'cursor-pointer' : 'cursor-not-allowed';
    }
    if (hoveredCell && inputMode === 'pawn') {
      if (
        currentPlayer &&
        hoveredCell.row === currentPlayer.position.row &&
        hoveredCell.col === currentPlayer.position.col
      ) {
        return 'cursor-grab';
      }
      if (legalPawnSet.has(`${hoveredCell.row},${hoveredCell.col}`)) {
        return 'cursor-pointer';
      }
    }
    return 'cursor-default';
  }, [isInteractive, pawnDrag, activePreview, previewValidation, hoveredCell, inputMode, currentPlayer, legalPawnSet]);

  const patternId = `pc-tex-${boardTexture}`;

  // Single explicit interaction state machine
  const interactionState: BoardInteractionState = useMemo(() => {
    if (isSubmitting) return 'MOVE_SUBMITTING';
    if (shaking) return 'MOVE_REJECTED';
    if (pawnDrag?.moved) return 'PAWN_DRAGGING';
    if (externalWallDrag?.active || touchWallDrag) return 'WALL_DRAGGING';
    if (pendingWall) return 'WALL_PENDING_CONFIRMATION';
    if (hoveredWall) return 'WALL_HOVER';
    if (pawnDrag) return 'PAWN_SELECTED';
    return 'IDLE';
  }, [isSubmitting, shaking, pawnDrag, externalWallDrag, touchWallDrag, pendingWall, hoveredWall]);

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseLeave={handleSvgPointerLeave}
      aria-label="PathClash Game Board"
      data-testid="game-board"
      data-interaction-state={interactionState}
      className={`relative mx-auto w-full aspect-square select-none rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${className} ${
        shaking ? 'animate-pc-shake' : ''
      }`}
    >
      {/* Subtle floating invalid-placement reason pill */}
      {activePreview && previewValidation && !previewValidation.valid && previewValidation.reason && (
        <div
          data-testid="wall-preview-reason"
          className="pointer-events-none absolute top-2 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-red-500/50 bg-[#090D19]/92 px-3 py-1 text-[11px] font-semibold text-red-200 shadow-lg backdrop-blur"
        >
          {previewValidation.reason}
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        onPointerMove={handleSvgPointerMove}
        onPointerDown={handleSvgPointerDown}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerCancel}
        onLostPointerCapture={handleSvgPointerCancel}
        onPointerLeave={handleSvgPointerLeave}
        className={`h-full w-full rounded-2xl shadow-2xl ${boardCursorClass}`}
        style={{
          backgroundColor: highContrast ? '#02040A' : theme.boardBg,
          border: `${highContrast ? '2.5px' : '1.5px'} solid ${highContrast ? '#FFFFFF' : theme.boardBorder}`,
          touchAction: isInteractive ? 'none' : 'pan-y',
        }}
      >
        <defs>
          <radialGradient id="pc-board-vignette" cx="50%" cy="42%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.035" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
          </radialGradient>
          {boardTexture === 'grid' && (
            <pattern id={patternId} width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
            </pattern>
          )}
          {boardTexture === 'carbon' && (
            <pattern id={patternId} width="12" height="12" patternUnits="userSpaceOnUse">
              <rect width="6" height="6" fill="rgba(255,255,255,0.04)" />
              <rect x="6" y="6" width="6" height="6" fill="rgba(255,255,255,0.04)" />
            </pattern>
          )}
          {boardTexture === 'linen' && (
            <pattern id={patternId} width="10" height="10" patternUnits="userSpaceOnUse">
              <line x1="0" y1="5" x2="10" y2="5" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
              <line x1="5" y1="0" x2="5" y2="10" stroke="rgba(255,255,255,0.025)" strokeWidth="1" />
            </pattern>
          )}
        </defs>

        {!highContrast && (
          <rect x={0} y={0} width={viewSize} height={viewSize} fill="url(#pc-board-vignette)" pointerEvents="none" />
        )}

        {boardTexture !== 'smooth' && (
          <rect x={0} y={0} width={viewSize} height={viewSize} fill={`url(#${patternId})`} pointerEvents="none" />
        )}

        {/* Goal-edge accent strips */}
        <rect
          x={BOARD_PAD}
          y={BOARD_PAD - 6}
          width={boardInner}
          height={highContrast ? 4 : 3}
          rx={1.5}
          fill={rotated ? playerColors[1] : playerColors[0]}
          opacity={highContrast ? 1 : 0.82}
        />
        <rect
          x={BOARD_PAD}
          y={BOARD_PAD + boardInner + 3}
          width={boardInner}
          height={highContrast ? 4 : 3}
          rx={1.5}
          fill={rotated ? playerColors[0] : playerColors[1]}
          opacity={highContrast ? 1 : 0.82}
        />
        {isFourPlayer && (
          <>
            <rect
              x={BOARD_PAD + boardInner + 3}
              y={BOARD_PAD}
              width={highContrast ? 4 : 3}
              height={boardInner}
              rx={1.5}
              fill={rotated ? playerColors[3] : playerColors[2]}
              opacity={highContrast ? 1 : 0.82}
            />
            <rect
              x={BOARD_PAD - 6}
              y={BOARD_PAD}
              width={highContrast ? 4 : 3}
              height={boardInner}
              rx={1.5}
              fill={rotated ? playerColors[2] : playerColors[3]}
              opacity={highContrast ? 1 : 0.82}
            />
          </>
        )}

        {/* Board cells */}
        {Array.from({ length: N }).map((_, r) =>
          Array.from({ length: N }).map((__, c) => {
            const x = cellX(c);
            const y = cellY(r);
            const isLegal = legalPawnSet.has(`${r},${c}`) && inputMode === 'pawn';
            const isDragTarget =
              Boolean(pawnDrag?.moved) &&
              isLegal &&
              pawnDrag?.hoveredCell?.row === r &&
              pawnDrag?.hoveredCell?.col === c;
            const isP1Goal = r === 0;
            const isP2Goal = r === N - 1;
            const isKbFocused = kbCursor?.row === r && kbCursor?.col === c;
            const isLastPawnDest =
              lastMove?.action.type === 'pawn' &&
              lastMove.action.to.row === r &&
              lastMove.action.to.col === c;

            let fill = highContrast ? '#0F172A' : theme.cellBg;
            if (isP1Goal) fill = highContrast ? '#1E1B4B' : theme.goalP1Bg;
            else if (isP2Goal) fill = highContrast ? '#083344' : theme.goalP2Bg;

            return (
              <g key={`cell-${r}-${c}`} data-cell={`${r}-${c}`}>
                <rect
                  x={x}
                  y={y}
                  width={BOARD_CELL}
                  height={BOARD_CELL}
                  rx={8}
                  fill={isDragTarget ? `${activePlayerColor}33` : fill}
                  stroke={
                    isDragTarget
                      ? activePlayerColor
                      : isKbFocused
                        ? '#22D3EE'
                        : isLegal
                          ? highContrast
                            ? '#22C55E'
                            : theme.legalDot
                          : isLastPawnDest
                            ? 'rgba(248, 250, 252, 0.48)'
                            : highContrast
                              ? 'rgba(255,255,255,0.28)'
                              : 'transparent'
                  }
                  strokeWidth={isDragTarget ? 2.8 : isKbFocused ? 2.5 : isLegal ? 2 : highContrast ? 1.2 : 1.5}
                  className="transition-colors duration-150"
                />
                {isLegal && (
                  <circle
                    cx={x + BOARD_CELL / 2}
                    cy={y + BOARD_CELL / 2}
                    r={isDragTarget ? 8.5 : highContrast ? 8 : 6.5}
                    fill={isDragTarget ? activePlayerColor : highContrast ? '#22C55E' : theme.legalDot}
                    opacity={isDragTarget ? 0.95 : highContrast ? 0.95 : 0.78}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      safeSubmitMove({ type: 'pawn', to: { row: r, col: c } });
                    }}
                  />
                )}
              </g>
            );
          })
        )}

        {/* Shortest-path overlay */}
        {shortestPaths.map(({ playerId, color, path }) => {
          if (path.length < 2) return null;
          const points = path
            .map((p) => `${cellX(p.col) + BOARD_CELL / 2},${cellY(p.row) + BOARD_CELL / 2}`)
            .join(' ');
          return (
            <polyline
              key={`spath-${playerId}`}
              points={points}
              fill="none"
              stroke={color}
              strokeWidth={3}
              strokeDasharray="6 6"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.55}
              pointerEvents="none"
            />
          );
        })}

        {/* Placed walls */}
        {game.walls.map((w, idx) => {
          const isLatest =
            lastMove?.action.type === 'wall' &&
            lastMove.action.wall.row === w.row &&
            lastMove.action.wall.col === w.col &&
            lastMove.action.wall.orientation === w.orientation;
          const shouldPop = isLatest && newlyAnimatedPly === game.ply;
          const ownerColor =
            typeof w.placedBy === 'number' ? playerColors[w.placedBy] : '#8B5CF6';

          return (
            <g key={`wall-${idx}-${w.row}-${w.col}-${w.orientation}`} pointerEvents="none">
              {renderWallRect(
                w.row,
                w.col,
                w.orientation,
                highContrast ? '#F8FAFC' : theme.wallColor,
                isLatest ? ownerColor : theme.wallStroke,
                1,
                isLatest,
                shouldPop
              )}
            </g>
          );
        })}

        {/* Active wall preview (valid uses player's theme color; invalid uses subtle red) */}
        {activePreview && previewValidation && (
          <g
            data-testid="wall-preview"
            data-valid={previewValidation.valid ? 'true' : 'false'}
            data-wall={`${activePreview.row}-${activePreview.col}-${activePreview.orientation}`}
            pointerEvents="none"
          >
            {renderWallRect(
              activePreview.row,
              activePreview.col,
              activePreview.orientation,
              previewValidation.valid ? activePlayerColor : 'rgba(239, 68, 68, 0.55)',
              previewValidation.valid ? '#F8FAFC' : '#FCA5A5',
              previewValidation.valid ? 0.88 : 0.82,
              previewValidation.valid
            )}
          </g>
        )}

        {/* Pawns */}
        {game.players.map((player) => {
          if (player.eliminated) return null;
          const isBeingDragged =
            Boolean(pawnDrag?.moved) && player.id === game.currentPlayerIndex;
          const cx = isBeingDragged
            ? pawnDrag!.svgX
            : cellX(player.position.col) + BOARD_CELL / 2;
          const cy = isBeingDragged
            ? pawnDrag!.svgY
            : cellY(player.position.row) + BOARD_CELL / 2;
          const fill = playerColors[player.id] ?? theme.p1Color;
          const isActiveTurn =
            game.status === 'playing' && game.currentPlayerIndex === player.id;

          return (
            <motion.g
              key={`pawn-${player.id}`}
              data-testid={`pawn-${player.id}`}
              initial={false}
              animate={{ x: cx, y: cy, scale: isBeingDragged ? 1.14 : 1 }}
              transition={
                noMotion || isBeingDragged
                  ? { duration: 0 }
                  : animIntensity === 'subtle'
                    ? { duration: 0.14 }
                    : { type: 'spring', stiffness: 360, damping: 28 }
              }
              pointerEvents="none"
            >
              {isActiveTurn && !isBeingDragged && (
                <circle
                  cx={0}
                  cy={0}
                  r={21}
                  fill="none"
                  stroke={fill}
                  strokeWidth={highContrast ? 3 : 2.5}
                  opacity={highContrast ? 0.92 : 0.65}
                />
              )}
              {renderPawnGlyph(
                pawnShape,
                fill,
                highContrast ? '#FFFFFF' : '#F8FAFC',
                isBeingDragged
              )}
            </motion.g>
          );
        })}

        {/* Algebraic coordinate labels */}
        {Array.from({ length: N }).map((_, i) => {
          const colIdx = rotated ? N - 1 - i : i;
          const rowIdx = rotated ? N - 1 - i : i;
          const fileChar = String.fromCharCode(97 + colIdx);
          const rankNum = N - rowIdx;

          return (
            <React.Fragment key={`coord-${i}`}>
              <text
                x={BOARD_PAD + i * BOARD_STEP + BOARD_CELL / 2}
                y={viewSize - 7}
                textAnchor="middle"
                fill={highContrast ? '#F8FAFC' : theme.coordColor}
                fontSize={11}
                fontWeight={highContrast ? 700 : 600}
                fontFamily="JetBrains Mono, monospace"
                pointerEvents="none"
              >
                {fileChar}
              </text>
              <text
                x={viewSize - 11}
                y={BOARD_PAD + i * BOARD_STEP + BOARD_CELL / 2 + 4}
                textAnchor="middle"
                fill={highContrast ? '#F8FAFC' : theme.coordColor}
                fontSize={11}
                fontWeight={highContrast ? 700 : 600}
                fontFamily="JetBrains Mono, monospace"
                pointerEvents="none"
              >
                {rankNum}
              </text>
            </React.Fragment>
          );
        })}
      </svg>
    </div>
  );
};

export const GameBoard = React.memo(GameBoardInner);
