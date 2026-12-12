import type { GoalEdge, PathResult, Position, Wall } from './types';

/**
 * Fast bitmask/lookup helper for wall blocking between two orthogonally adjacent cells.
 * Walls are stored at intersections (row, col) with 0 <= row < boardSize - 1 and 0 <= col < boardSize - 1.
 * - Horizontal wall 'H' at (r, c) blocks (r, c)<->(r+1, c) and (r, c+1)<->(r+1, c+1).
 * - Vertical wall 'V' at (r, c) blocks (r, c)<->(r, c+1) and (r+1, c)<->(r+1, c+1).
 */
export function buildWallLookup(walls: readonly Wall[], boardSize: number): {
  horizontal: Uint8Array;
  vertical: Uint8Array;
} {
  const dim = boardSize - 1;
  const horizontal = new Uint8Array(dim * dim);
  const vertical = new Uint8Array(dim * dim);

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const idx = w.row * dim + w.col;
    if (w.orientation === 'H') {
      horizontal[idx] = 1;
    } else {
      vertical[idx] = 1;
    }
  }
  return { horizontal, vertical };
}

export function isWallBlockingStep(
  fromRow: number,
  fromCol: number,
  toRow: number,
  toCol: number,
  boardSize: number,
  horizontal: Uint8Array,
  vertical: Uint8Array
): boolean {
  const dim = boardSize - 1;
  const dr = toRow - fromRow;
  const dc = toCol - fromCol;

  if (dr === -1 && dc === 0) {
    // Moving UP: crosses horizontal edge at wallRow = toRow
    const wr = toRow;
    if (wr < 0 || wr >= dim) return false;
    const leftBlocked = fromCol - 1 >= 0 && horizontal[wr * dim + (fromCol - 1)] === 1;
    const rightBlocked = fromCol < dim && horizontal[wr * dim + fromCol] === 1;
    return leftBlocked || rightBlocked;
  }

  if (dr === 1 && dc === 0) {
    // Moving DOWN: crosses horizontal edge at wallRow = fromRow
    const wr = fromRow;
    if (wr < 0 || wr >= dim) return false;
    const leftBlocked = fromCol - 1 >= 0 && horizontal[wr * dim + (fromCol - 1)] === 1;
    const rightBlocked = fromCol < dim && horizontal[wr * dim + fromCol] === 1;
    return leftBlocked || rightBlocked;
  }

  if (dr === 0 && dc === -1) {
    // Moving LEFT: crosses vertical edge at wallCol = toCol
    const wc = toCol;
    if (wc < 0 || wc >= dim) return false;
    const topBlocked = fromRow - 1 >= 0 && vertical[(fromRow - 1) * dim + wc] === 1;
    const bottomBlocked = fromRow < dim && vertical[fromRow * dim + wc] === 1;
    return topBlocked || bottomBlocked;
  }

  if (dr === 0 && dc === 1) {
    // Moving RIGHT: crosses vertical edge at wallCol = fromCol
    const wc = fromCol;
    if (wc < 0 || wc >= dim) return false;
    const topBlocked = fromRow - 1 >= 0 && vertical[(fromRow - 1) * dim + wc] === 1;
    const bottomBlocked = fromRow < dim && vertical[fromRow * dim + wc] === 1;
    return topBlocked || bottomBlocked;
  }

  return true;
}

export function isGoalPosition(row: number, col: number, goalEdge: GoalEdge, boardSize: number): boolean {
  switch (goalEdge) {
    case 'TOP':
      return row === 0;
    case 'BOTTOM':
      return row === boardSize - 1;
    case 'LEFT':
      return col === 0;
    case 'RIGHT':
      return col === boardSize - 1;
  }
}

/**
 * Fast BFS returning shortest distance to goal edge (or -1 if unreachable).
 * Used heavily by wall validation and AI evaluation.
 */
export function shortestPathDistance(
  start: Position,
  goalEdge: GoalEdge,
  boardSize: number,
  horizontal: Uint8Array,
  vertical: Uint8Array
): number {
  if (isGoalPosition(start.row, start.col, goalEdge, boardSize)) {
    return 0;
  }

  const total = boardSize * boardSize;
  const visited = new Uint8Array(total);
  const queueRow = new Int8Array(total);
  const queueCol = new Int8Array(total);
  const queueDist = new Int16Array(total);

  let head = 0;
  let tail = 0;

  const startIdx = start.row * boardSize + start.col;
  visited[startIdx] = 1;
  queueRow[tail] = start.row;
  queueCol[tail] = start.col;
  queueDist[tail] = 0;
  tail++;

  // Order directions slightly favoring goal edge for earlier hits
  const dirs: readonly [number, number][] =
    goalEdge === 'TOP'
      ? [[-1, 0], [0, -1], [0, 1], [1, 0]]
      : goalEdge === 'BOTTOM'
        ? [[1, 0], [0, -1], [0, 1], [-1, 0]]
        : goalEdge === 'LEFT'
          ? [[0, -1], [-1, 0], [1, 0], [0, 1]]
          : [[0, 1], [-1, 0], [1, 0], [0, -1]];

  while (head < tail) {
    const r = queueRow[head];
    const c = queueCol[head];
    const d = queueDist[head];
    head++;

    for (let i = 0; i < 4; i++) {
      const nr = r + dirs[i][0];
      const nc = c + dirs[i][1];
      if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) continue;

      const nIdx = nr * boardSize + nc;
      if (visited[nIdx]) continue;

      if (isWallBlockingStep(r, c, nr, nc, boardSize, horizontal, vertical)) continue;

      if (isGoalPosition(nr, nc, goalEdge, boardSize)) {
        return d + 1;
      }

      visited[nIdx] = 1;
      queueRow[tail] = nr;
      queueCol[tail] = nc;
      queueDist[tail] = d + 1;
      tail++;
    }
  }

  return -1;
}

/**
 * Full BFS returning shortest path coordinates as well as distance and reachability.
 */
export function findShortestPath(
  start: Position,
  goalEdge: GoalEdge,
  boardSize: number,
  walls: readonly Wall[]
): PathResult {
  const { horizontal, vertical } = buildWallLookup(walls, boardSize);
  if (isGoalPosition(start.row, start.col, goalEdge, boardSize)) {
    return { reachable: true, distance: 0, path: [{ ...start }] };
  }

  const total = boardSize * boardSize;
  const visited = new Uint8Array(total);
  const parent = new Int16Array(total).fill(-1);
  const queue = new Int16Array(total);

  let head = 0;
  let tail = 0;
  const startIdx = start.row * boardSize + start.col;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const dirs: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  let goalIdx = -1;

  while (head < tail) {
    const curr = queue[head++];
    const r = Math.floor(curr / boardSize);
    const c = curr % boardSize;

    for (let i = 0; i < 4; i++) {
      const nr = r + dirs[i][0];
      const nc = c + dirs[i][1];
      if (nr < 0 || nr >= boardSize || nc < 0 || nc >= boardSize) continue;

      const nIdx = nr * boardSize + nc;
      if (visited[nIdx]) continue;
      if (isWallBlockingStep(r, c, nr, nc, boardSize, horizontal, vertical)) continue;

      visited[nIdx] = 1;
      parent[nIdx] = curr;
      if (isGoalPosition(nr, nc, goalEdge, boardSize)) {
        goalIdx = nIdx;
        head = tail; // break outer loop
        break;
      }
      queue[tail++] = nIdx;
    }
  }

  if (goalIdx === -1) {
    return { reachable: false, distance: Infinity, path: [] };
  }

  const path: Position[] = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    path.push({ row: Math.floor(cursor / boardSize), col: cursor % boardSize });
    cursor = parent[cursor];
  }
  path.reverse();

  return {
    reachable: true,
    distance: path.length - 1,
    path,
  };
}
