import { describe, expect, it } from 'vitest';
import {
  BOARD_CELL,
  BOARD_GAP,
  BOARD_PAD,
  BOARD_STEP,
  getBoardViewSize,
  hitTestBoardPoint,
  snapSvgPointToWall,
  svgPointToCell,
} from './boardGeometry';

describe('boardGeometry — dedicated cell vs wall hitboxes & rotation', () => {
  const N = 9;

  it('classifies the center of every ordinary board cell as a cell (never a wall)', () => {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const cx = BOARD_PAD + c * BOARD_STEP + BOARD_CELL / 2;
        const cy = BOARD_PAD + r * BOARD_STEP + BOARD_CELL / 2;
        const hit = hitTestBoardPoint(cx, cy, N, false);
        expect(hit).toEqual({ kind: 'cell', row: r, col: c });
      }
    }
  });

  it('detects horizontal and vertical wall gaps accurately', () => {
    // Horizontal gap between row 3 and row 4 near col 4
    const hx = BOARD_PAD + 4 * BOARD_STEP + BOARD_CELL / 2;
    const hy = BOARD_PAD + 3 * BOARD_STEP + BOARD_CELL + BOARD_GAP / 2;
    const hHit = hitTestBoardPoint(hx, hy, N, false);
    expect(hHit.kind).toBe('wall');
    if (hHit.kind === 'wall') {
      expect(hHit.wall.orientation).toBe('H');
      expect(hHit.wall.row).toBe(3);
      expect(hHit.wall.col).toBe(4);
    }

    // Vertical gap between col 2 and col 3 near row 5
    const vx = BOARD_PAD + 2 * BOARD_STEP + BOARD_CELL + BOARD_GAP / 2;
    const vy = BOARD_PAD + 5 * BOARD_STEP + BOARD_CELL / 2;
    const vHit = hitTestBoardPoint(vx, vy, N, false);
    expect(vHit.kind).toBe('wall');
    if (vHit.kind === 'wall') {
      expect(vHit.wall.orientation).toBe('V');
      expect(vHit.wall.row).toBe(5);
      expect(vHit.wall.col).toBe(2);
    }
  });

  it('returns outside when pointer leaves the board area', () => {
    const viewSize = getBoardViewSize(N);
    expect(hitTestBoardPoint(2, 2, N, false)).toEqual({ kind: 'outside' });
    expect(hitTestBoardPoint(viewSize - 2, viewSize - 2, N, false)).toEqual({ kind: 'outside' });
    expect(snapSvgPointToWall(-20, 100, N, false)).toBeNull();
  });

  it('maps rotated board coordinates consistently for both cells and walls', () => {
    // Visual top-left cell (0,0) on a rotated 9x9 board corresponds to logical (8,8)
    const cx = BOARD_PAD + BOARD_CELL / 2;
    const cy = BOARD_PAD + BOARD_CELL / 2;
    expect(hitTestBoardPoint(cx, cy, N, true)).toEqual({ kind: 'cell', row: 8, col: 8 });
    expect(svgPointToCell(cx, cy, N, true)).toEqual({ row: 8, col: 8 });

    // Visual top-most horizontal wall (vr=0, vc=0) on rotated 9x9 maps to logical (7, 7)
    const hx = BOARD_PAD + BOARD_CELL / 2;
    const hy = BOARD_PAD + BOARD_CELL + BOARD_GAP / 2;
    const hHit = hitTestBoardPoint(hx, hy, N, true);
    expect(hHit).toEqual({
      kind: 'wall',
      wall: { row: 7, col: 7, orientation: 'H' },
    });
  });
});
