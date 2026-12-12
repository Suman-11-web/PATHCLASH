import type { Position, WallOrientation } from './types';

export const BOARD_CELL = 52;
export const BOARD_GAP = 12;
export const BOARD_STEP = BOARD_CELL + BOARD_GAP;
export const BOARD_PAD = 26;

export interface WallAnchor {
  row: number;
  col: number;
  orientation: WallOrientation;
}

export type BoardHitResult =
  | { kind: 'outside' }
  | { kind: 'cell'; row: number; col: number }
  | { kind: 'wall'; wall: WallAnchor };

export function getBoardViewSize(boardSize: number): number {
  return boardSize * BOARD_CELL + (boardSize - 1) * BOARD_GAP + BOARD_PAD * 2;
}

export function toVisualRow(r: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 1 - r : r;
}

export function toVisualCol(c: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 1 - c : c;
}

export function fromVisualRow(vr: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 1 - vr : vr;
}

export function fromVisualCol(vc: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 1 - vc : vc;
}

export function toVisualWallRow(r: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 2 - r : r;
}

export function toVisualWallCol(c: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 2 - c : c;
}

export function fromVisualWallRow(vr: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 2 - vr : vr;
}

export function fromVisualWallCol(vc: number, boardSize: number, rotated: boolean): number {
  return rotated ? boardSize - 2 - vc : vc;
}

export function clientToSvgPoint(
  svgEl: SVGSVGElement,
  clientX: number,
  clientY: number,
  boardSize: number
): { x: number; y: number } {
  const ctm = svgEl.getScreenCTM();
  if (ctm) {
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }
  const rect = svgEl.getBoundingClientRect();
  const viewSize = getBoardViewSize(boardSize);
  return {
    x: ((clientX - rect.left) / Math.max(1, rect.width)) * viewSize,
    y: ((clientY - rect.top) / Math.max(1, rect.height)) * viewSize,
  };
}

/**
 * Precisely classifies an SVG board coordinate into:
 * - 'outside' (outside the playable board area)
 * - 'cell' (inside the safe center of a board square — NEVER triggers wall preview)
 * - 'wall' (inside a horizontal or vertical barricade gap between cells)
 */
export function hitTestBoardPoint(
  svgX: number,
  svgY: number,
  boardSize: number,
  rotated: boolean,
  options: {
    forcedOrientation?: WallOrientation | null;
    isTouch?: boolean;
  } = {}
): BoardHitResult {
  const boardInner = boardSize * BOARD_CELL + (boardSize - 1) * BOARD_GAP;
  const vx = svgX - BOARD_PAD;
  const vy = svgY - BOARD_PAD;

  if (vx < -4 || vy < -4 || vx > boardInner + 4 || vy > boardInner + 4) {
    return { kind: 'outside' };
  }

  const clampedX = Math.max(0, Math.min(boardInner - 0.01, vx));
  const clampedY = Math.max(0, Math.min(boardInner - 0.01, vy));

  const vCol = Math.min(boardSize - 1, Math.floor(clampedX / BOARD_STEP));
  const vRow = Math.min(boardSize - 1, Math.floor(clampedY / BOARD_STEP));
  const inCellX = clampedX - vCol * BOARD_STEP; // 0..64 (cell is 0..52, gap is 52..64)
  const inCellY = clampedY - vRow * BOARD_STEP;

  // Touch gets a slightly wider invisible wall margin while still keeping a generous cell center
  const wallEdgeMargin = options.isTouch ? 9 : 5;

  // Determine distance to nearest horizontal gap center (between rows)
  let nearHGap = false;
  let hDist = Infinity;
  let visualWallRowForH = -1;

  if (inCellY >= BOARD_CELL - wallEdgeMargin && vRow < boardSize - 1) {
    nearHGap = true;
    hDist = Math.abs(inCellY - (BOARD_CELL + BOARD_GAP / 2));
    visualWallRowForH = vRow;
  } else if (inCellY <= wallEdgeMargin && vRow > 0) {
    nearHGap = true;
    hDist = Math.abs(inCellY + BOARD_GAP / 2);
    visualWallRowForH = vRow - 1;
  }

  // Determine distance to nearest vertical gap center (between cols)
  let nearVGap = false;
  let vDist = Infinity;
  let visualWallColForV = -1;

  if (inCellX >= BOARD_CELL - wallEdgeMargin && vCol < boardSize - 1) {
    nearVGap = true;
    vDist = Math.abs(inCellX - (BOARD_CELL + BOARD_GAP / 2));
    visualWallColForV = vCol;
  } else if (inCellX <= wallEdgeMargin && vCol > 0) {
    nearVGap = true;
    vDist = Math.abs(inCellX + BOARD_GAP / 2);
    visualWallColForV = vCol - 1;
  }

  const forced = options.forcedOrientation ?? null;

  // If forced orientation is active, only trigger wall hit in matching gap zones
  const allowH = nearHGap && (forced === null || forced === 'H');
  const allowV = nearVGap && (forced === null || forced === 'V');

  if (allowH || allowV) {
    const chooseH = allowH && (!allowV || hDist <= vDist);
    const dim = boardSize - 1;

    if (chooseH) {
      const vr = Math.max(0, Math.min(dim - 1, visualWallRowForH));
      const vc = Math.max(0, Math.min(dim - 1, Math.floor((clampedX - BOARD_CELL * 0.35) / BOARD_STEP)));
      return {
        kind: 'wall',
        wall: {
          row: fromVisualWallRow(vr, boardSize, rotated),
          col: fromVisualWallCol(vc, boardSize, rotated),
          orientation: 'H',
        },
      };
    } else {
      const vc = Math.max(0, Math.min(dim - 1, visualWallColForV));
      const vr = Math.max(0, Math.min(dim - 1, Math.floor((clampedY - BOARD_CELL * 0.35) / BOARD_STEP)));
      return {
        kind: 'wall',
        wall: {
          row: fromVisualWallRow(vr, boardSize, rotated),
          col: fromVisualWallCol(vc, boardSize, rotated),
          orientation: 'V',
        },
      };
    }
  }

  // Strictly inside an ordinary board cell
  if (inCellX <= BOARD_CELL && inCellY <= BOARD_CELL) {
    return {
      kind: 'cell',
      row: fromVisualRow(vRow, boardSize, rotated),
      col: fromVisualCol(vCol, boardSize, rotated),
    };
  }

  return { kind: 'outside' };
}

/**
 * Maps an SVG coordinate to a board cell (used when dropping a dragged pawn).
 */
export function svgPointToCell(
  svgX: number,
  svgY: number,
  boardSize: number,
  rotated: boolean
): Position | null {
  const boardInner = boardSize * BOARD_CELL + (boardSize - 1) * BOARD_GAP;
  const vx = svgX - BOARD_PAD;
  const vy = svgY - BOARD_PAD;
  if (vx < 0 || vy < 0 || vx > boardInner || vy > boardInner) return null;

  const vCol = Math.min(boardSize - 1, Math.floor(vx / BOARD_STEP));
  const vRow = Math.min(boardSize - 1, Math.floor(vy / BOARD_STEP));
  return {
    row: fromVisualRow(vRow, boardSize, rotated),
    col: fromVisualCol(vCol, boardSize, rotated),
  };
}

/**
 * Snaps an arbitrary SVG point over the board to the nearest valid wall anchor
 * (used when dragging a barricade from the wall inventory onto the board).
 */
export function snapSvgPointToWall(
  svgX: number,
  svgY: number,
  boardSize: number,
  rotated: boolean,
  preferredOrientation: WallOrientation | null = null
): WallAnchor | null {
  const boardInner = boardSize * BOARD_CELL + (boardSize - 1) * BOARD_GAP;
  const vx = svgX - BOARD_PAD;
  const vy = svgY - BOARD_PAD;
  if (vx < -14 || vy < -14 || vx > boardInner + 14 || vy > boardInner + 14) {
    return null;
  }

  const dim = boardSize - 1;
  const clampedX = Math.max(0, Math.min(boardInner, vx));
  const clampedY = Math.max(0, Math.min(boardInner, vy));

  // Nearest horizontal gap line y = vr * STEP + CELL + GAP/2
  const rawVrH = Math.round((clampedY - (BOARD_CELL + BOARD_GAP / 2)) / BOARD_STEP);
  const vrH = Math.max(0, Math.min(dim - 1, rawVrH));
  const distToH = Math.abs(clampedY - (vrH * BOARD_STEP + BOARD_CELL + BOARD_GAP / 2));

  // Nearest vertical gap line x = vc * STEP + CELL + GAP/2
  const rawVcV = Math.round((clampedX - (BOARD_CELL + BOARD_GAP / 2)) / BOARD_STEP);
  const vcV = Math.max(0, Math.min(dim - 1, rawVcV));
  const distToV = Math.abs(clampedX - (vcV * BOARD_STEP + BOARD_CELL + BOARD_GAP / 2));

  const orientation: WallOrientation =
    preferredOrientation ?? (distToH <= distToV ? 'H' : 'V');

  if (orientation === 'H') {
    const vc = Math.max(0, Math.min(dim - 1, Math.floor((clampedX - BOARD_CELL * 0.35) / BOARD_STEP)));
    return {
      row: fromVisualWallRow(vrH, boardSize, rotated),
      col: fromVisualWallCol(vc, boardSize, rotated),
      orientation: 'H',
    };
  }

  const vr = Math.max(0, Math.min(dim - 1, Math.floor((clampedY - BOARD_CELL * 0.35) / BOARD_STEP)));
  return {
    row: fromVisualWallRow(vr, boardSize, rotated),
    col: fromVisualWallCol(vcV, boardSize, rotated),
    orientation: 'V',
  };
}
