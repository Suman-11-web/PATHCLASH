# PathClash — Official Game Rules

## Standard Two-Player Mode

- **Board:** 9×9 grid (columns `a`–`i`, rows `1`–`9`). Custom unranked modes also support `7×7` and `11×11`.
- **Starting Positions:**
  - Player 1 (Violet) starts at the center of the bottom edge (`e1`) and wins by reaching any square on row `9` (top edge).
  - Player 2 (Cyan) starts at the center of the top edge (`e9`) and wins by reaching any square on row `1` (bottom edge).
- **Wall Inventory:** Each player begins with **10 walls** (configurable in custom modes).
- **Turn Structure:** On your turn, either **move your pawn** OR **place one wall**.

## Pawn Movement & Jump Rules

1. **Orthogonal Step:** Move 1 square up, down, left, or right if no wall blocks the edge between the squares.
2. **Straight Jump:** When directly adjacent to an opponent pawn with no wall between you, you may jump straight over them to the square immediately behind them — provided that square is in bounds, unobstructed by a wall, and empty.
3. **Diagonal Side-Step:** If and only if a straight jump is blocked by a wall, the board edge, or another pawn, you may move to an unobstructed square immediately to the left or right of the opponent pawn.

## Wall Placement Rules

- Walls sit **between** board cells (never occupying cells) and span two cells (`Horizontal` or `Vertical`).
- Walls cannot go out of bounds, overlap an existing wall segment, or cross a perpendicular wall at the same intersection.
- **No-Trap Rule (BFS Path Preservation):** A wall is illegal if it completely eliminates all legal paths for *any* active player to reach their goal edge. Both the TypeScript and Python engines enforce this using Breadth-First Search (BFS).

## Four-Player Arena Specification

- **Players & Starting Edges (9×9 default, also supports 7×7 and 11×11):**
  - **Seat 0 — South (Violet `#8B5CF6`)**: Starts at `(size-1, mid)` (bottom center, `e1`), goal edge `TOP` (row `0`).
  - **Seat 1 — North (Cyan `#22D3EE`)**: Starts at `(0, mid)` (top center, `e9`), goal edge `BOTTOM` (row `size-1`).
  - **Seat 2 — West (Amber `#F59E0B`)**: Starts at `(mid, 0)` (left center, `a5`), goal edge `RIGHT` (col `size-1`).
  - **Seat 3 — East (Rose `#EC4899`)**: Starts at `(mid, size-1)` (right center, `i5`), goal edge `LEFT` (col `0`).
- **Wall Inventory:** Default **5 walls per player** (20 total walls on the board), configurable in custom/private rooms (`3`–`8` walls).
- **Turn Rotation:** Server-authoritative rotation `0 → 1 → 2 → 3 → 0`, automatically skipping eliminated players.
- **Four-Player Jump & Diagonal Rules:**
  - **Straight Jump:** Jump over an orthogonally adjacent active pawn to the square directly behind them if in bounds, unobstructed by a wall, and **unoccupied**.
  - **Third-Pawn / Wall / Edge Block → Diagonal Side-Step:** If the square directly behind an adjacent pawn is blocked by a wall, the board edge, **or a third active pawn**, the moving player may side-step diagonally to either square perpendicular to the jump direction around the adjacent pawn, provided no wall blocks that perpendicular edge and the landing square is unoccupied.
  - **No Double-Jumps:** Jumping over two pawns in a single move is never permitted.
- **Four-Player BFS Path Preservation:** Before accepting any wall placement, BFS runs for **all active (non-eliminated) players**. If any active player loses all paths to their respective goal edge (`TOP`, `BOTTOM`, `LEFT`, or `RIGHT`), the wall is rejected with `BLOCKS_PATH`.
- **Win, Resignation, Timeout & Disconnection:**
  - First active player to reach any square on their goal edge wins immediately (`goal_reached`).
  - If a player resigns or runs out of time in a 4-player match, they are marked **eliminated** (their pawn is removed from active occupancy and BFS checks) and play continues among the remaining active players.
  - When only **one active player** remains after eliminations, that player wins immediately (`resignation` or `timeout`).
- **Competitive Separation:** Four-Player Arena matches are unranked (`four_player` / `friend`) and do not affect 1v1 Ranked Arena Elo ratings.
