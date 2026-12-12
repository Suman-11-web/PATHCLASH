import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  findShortestPath,
  getLegalPawnMoves,
  validateWallPlacement,
} from '../game-engine';
import type { GameState, MoveAction, Position, WallOrientation } from '../game-engine/types';
import { BOARD_THEMES } from '../themes/boardThemes';
import {
  PAWN_COLOR_PRESETS,
  useSettingsStore,
  type BoardVisualConfig,
  type PawnShapeId,
} from '../stores/useSettingsStore';
import type { InputMode } from '../stores/useGameStore';

interface GameBoardProps {
  game: GameState;
  inputMode: InputMode;
  pendingWall: { row: number; col: number; orientation: WallOrientation } | null;
  onMove: (action: MoveAction) => void;
  onSelectPendingWall: (wall: { row: number; col: number; orientation: WallOrientation } | null) => void;
  onSetInputMode?: (mode: InputMode) => void;
  onUndo?: () => void;
  disabled?: boolean;
  rotated?: boolean;
  errorNonce?: number;
  highlightShortestPath?: boolean;
  previewOverride?: Partial<BoardVisualConfig>;
}

const CELL = 52;
const GAP = 12;
const STEP = CELL + GAP;
const PAD = 26;

const EXTRA_4P_COLORS = ['#F59E0B', '#EC4899'];

function renderPawnGlyph(shape: PawnShapeId, fill: string, stroke: string) {
  switch (shape) {
    case 'diamond':
      return (
        <>
          <polygon
            points="0,-19 18,0 0,19 -18,0"
            fill={fill}
            stroke={stroke}
            strokeWidth={2.5}
            style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.45))' }}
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
            style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.45))' }}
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
            style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.45))' }}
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
            style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.45))' }}
          />
          <circle cx={-4.5} cy={-4.5} r={4} fill="#FFFFFF" opacity={0.35} />
        </>
      );
  }
}

export const GameBoard: React.FC<GameBoardProps> = ({
  game,
  inputMode,
  pendingWall,
  onMove,
  onSelectPendingWall,
  onSetInputMode,
  onUndo,
  disabled = false,
  rotated = false,
  errorNonce = 0,
  highlightShortestPath = false,
  previewOverride,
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
  const playerColors = [
    presetColors ? presetColors[0] : theme.p1Color,
    presetColors ? presetColors[1] : theme.p2Color,
    presetColors ? presetColors[2] : EXTRA_4P_COLORS[0],
    presetColors ? presetColors[3] : EXTRA_4P_COLORS[1],
  ];

  const [hoveredWall, setHoveredWall] = useState<{
    row: number;
    col: number;
    orientation: WallOrientation;
  } | null>(null);
  const [kbCursor, setKbCursor] = useState<Position | null>(null);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (errorNonce > 0 && !noMotion) {
      setShaking(true);
      const t = setTimeout(() => setShaking(false), 300);
      return () => clearTimeout(t);
    }
  }, [errorNonce, noMotion]);

  const N = game.boardSize;
  const isFourPlayer = game.players.length === 4;
  const boardInner = N * CELL + (N - 1) * GAP;
  const viewSize = boardInner + PAD * 2;

  const legalPawnMoves = useMemo(
    () => (disabled || game.status !== 'playing' ? [] : getLegalPawnMoves(game)),
    [game, disabled]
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

  const toVisualRow = (r: number) => (rotated ? N - 1 - r : r);
  const toVisualCol = (c: number) => (rotated ? N - 1 - c : c);
  const toVisualWallRow = (r: number) => (rotated ? N - 2 - r : r);
  const toVisualWallCol = (c: number) => (rotated ? N - 2 - c : c);

  const cellX = (c: number) => PAD + toVisualCol(c) * STEP;
  const cellY = (r: number) => PAD + toVisualRow(r) * STEP;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || game.status !== 'playing') return;

    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      onSetInputMode?.(inputMode === 'wall_H' ? 'pawn' : 'wall_H');
      return;
    }
    if (e.key === 'v' || e.key === 'V') {
      e.preventDefault();
      onSetInputMode?.(inputMode === 'wall_V' ? 'pawn' : 'wall_V');
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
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
      const base = kbCursor ?? game.players[game.currentPlayerIndex].position;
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
        onMove({ type: 'pawn', to: kbCursor });
      } else {
        const orientation: WallOrientation = inputMode === 'wall_H' ? 'H' : 'V';
        onMove({ type: 'wall', wall: { row: kbCursor.row, col: kbCursor.col, orientation } });
      }
    }
  };

  const activePreview = pendingWall ?? hoveredWall;
  const previewValidation = useMemo(() => {
    if (!activePreview || disabled || game.status !== 'playing') return null;
    return validateWallPlacement(game, activePreview);
  }, [activePreview, game, disabled]);

  const currentPlayerWalls = game.players[game.currentPlayerIndex]?.wallsRemaining ?? 0;

  const renderWallRect = (
    row: number,
    col: number,
    orientation: WallOrientation,
    fill: string,
    stroke: string,
    opacity = 1,
    glow = false
  ) => {
    const vr = toVisualWallRow(row);
    const vc = toVisualWallCol(col);
    const thickness = wallDesign === 'minimal' ? GAP - 5 : GAP - 2;
    const rx = wallDesign === 'beveled' ? 2 : thickness / 2;
    const offset = (GAP - thickness) / 2;
    const effectiveStroke =
      wallDesign === 'laser' ? '#22D3EE' : highContrast ? '#FFFFFF' : stroke;
    const effectiveFilter =
      glow || wallDesign === 'laser'
        ? `drop-shadow(0 0 ${wallDesign === 'laser' ? '10px rgba(34,211,238,0.85)' : '8px rgba(139,92,246,0.75)'})`
        : undefined;

    if (orientation === 'H') {
      const x = PAD + vc * STEP;
      const y = PAD + vr * STEP + CELL + offset;
      const width = CELL * 2 + GAP;
      return (
        <g opacity={opacity}>
          <rect
            x={x}
            y={y}
            width={width}
            height={thickness}
            rx={rx}
            fill={fill}
            stroke={effectiveStroke}
            strokeWidth={glow || highContrast ? 2 : 1}
            style={effectiveFilter ? { filter: effectiveFilter } : undefined}
          />
          {wallDesign === 'beveled' && (
            <line
              x1={x + 4}
              y1={y + 2}
              x2={x + width - 4}
              y2={y + 2}
              stroke="#FFFFFF"
              strokeWidth={1.2}
              opacity={0.45}
            />
          )}
        </g>
      );
    }

    const x = PAD + vc * STEP + CELL + offset;
    const y = PAD + vr * STEP;
    const height = CELL * 2 + GAP;
    return (
      <g opacity={opacity}>
        <rect
          x={x}
          y={y}
          width={thickness}
          height={height}
          rx={rx}
          fill={fill}
          stroke={effectiveStroke}
          strokeWidth={glow || highContrast ? 2 : 1}
          style={effectiveFilter ? { filter: effectiveFilter } : undefined}
        />
        {wallDesign === 'beveled' && (
          <line
            x1={x + 2}
            y1={y + 4}
            x2={x + 2}
            y2={y + height - 4}
            stroke="#FFFFFF"
            strokeWidth={1.2}
            opacity={0.45}
          />
        )}
      </g>
    );
  };

  const handleWallGrooveClick = (
    row: number,
    col: number,
    orientation: WallOrientation,
    isTouchMode: boolean
  ) => {
    if (disabled || game.status !== 'playing') return;
    if (isTouchMode) {
      if (
        pendingWall &&
        pendingWall.row === row &&
        pendingWall.col === col &&
        pendingWall.orientation === orientation
      ) {
        onMove({ type: 'wall', wall: { row, col, orientation } });
      } else {
        onSelectPendingWall({ row, col, orientation });
      }
    } else {
      onMove({ type: 'wall', wall: { row, col, orientation } });
    }
  };

  const patternId = `pc-tex-${boardTexture}`;

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setHoveredWall(null)}
      aria-label="PathClash Game Board"
      className={`relative mx-auto w-full max-w-[600px] aspect-square select-none rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
        shaking ? 'animate-pc-shake' : ''
      }`}
    >
      <svg
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        className="h-full w-full rounded-2xl shadow-2xl"
        style={{
          backgroundColor: highContrast ? '#02040A' : theme.boardBg,
          border: `${highContrast ? '2.5px' : '1.5px'} solid ${highContrast ? '#FFFFFF' : theme.boardBorder}`,
        }}
      >
        <defs>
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

        {boardTexture !== 'smooth' && (
          <rect x={0} y={0} width={viewSize} height={viewSize} fill={`url(#${patternId})`} pointerEvents="none" />
        )}

        {/* Goal-edge accent strips (Top/Bottom always, plus Left/Right for 4-Player Arena) */}
        <rect
          x={PAD}
          y={PAD - 6}
          width={boardInner}
          height={highContrast ? 4 : 3}
          rx={1.5}
          fill={rotated ? playerColors[1] : playerColors[0]}
          opacity={highContrast ? 1 : 0.78}
        />
        <rect
          x={PAD}
          y={PAD + boardInner + 3}
          width={boardInner}
          height={highContrast ? 4 : 3}
          rx={1.5}
          fill={rotated ? playerColors[0] : playerColors[1]}
          opacity={highContrast ? 1 : 0.78}
        />
        {isFourPlayer && (
          <>
            <rect
              x={PAD + boardInner + 3}
              y={PAD}
              width={highContrast ? 4 : 3}
              height={boardInner}
              rx={1.5}
              fill={rotated ? playerColors[3] : playerColors[2]}
              opacity={highContrast ? 1 : 0.8}
            />
            <rect
              x={PAD - 6}
              y={PAD}
              width={highContrast ? 4 : 3}
              height={boardInner}
              rx={1.5}
              fill={rotated ? playerColors[2] : playerColors[3]}
              opacity={highContrast ? 1 : 0.8}
            />
          </>
        )}

        {/* Board cells */}
        {Array.from({ length: N }).map((_, r) =>
          Array.from({ length: N }).map((__, c) => {
            const x = cellX(c);
            const y = cellY(r);
            const isLegal = legalPawnSet.has(`${r},${c}`) && inputMode === 'pawn';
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
              <g
                key={`cell-${r}-${c}`}
                onClick={() => {
                  if (disabled || game.status !== 'playing') return;
                  if (inputMode === 'pawn') {
                    if (isLegal) {
                      onMove({ type: 'pawn', to: { row: r, col: c } });
                    }
                  } else {
                    const wr = Math.min(r, N - 2);
                    const wc = Math.min(c, N - 2);
                    const orientation: WallOrientation = inputMode === 'wall_H' ? 'H' : 'V';
                    handleWallGrooveClick(wr, wc, orientation, true);
                  }
                }}
                className={isLegal || inputMode !== 'pawn' ? 'cursor-pointer' : ''}
              >
                <rect
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  rx={8}
                  fill={fill}
                  stroke={
                    isKbFocused
                      ? '#22D3EE'
                      : isLegal
                        ? highContrast
                          ? '#22C55E'
                          : theme.legalDot
                        : isLastPawnDest
                          ? 'rgba(248, 250, 252, 0.5)'
                          : highContrast
                            ? 'rgba(255,255,255,0.28)'
                            : 'transparent'
                  }
                  strokeWidth={isKbFocused ? 2.5 : isLegal ? 2.2 : highContrast ? 1.2 : 1.5}
                  className="transition-colors duration-150"
                />
                {isLegal && (
                  <circle
                    cx={x + CELL / 2}
                    cy={y + CELL / 2}
                    r={highContrast ? 8 : 6.5}
                    fill={highContrast ? '#22C55E' : theme.legalDot}
                    opacity={highContrast ? 0.95 : 0.78}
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
            .map((p) => `${cellX(p.col) + CELL / 2},${cellY(p.row) + CELL / 2}`)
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

        {/* Interactive wall groove hitboxes */}
        {!disabled && game.status === 'playing' && currentPlayerWalls > 0 && (
          <g>
            {Array.from({ length: N - 1 }).map((_, wr) =>
              Array.from({ length: N - 1 }).map((__, wc) => {
                const vr = toVisualWallRow(wr);
                const vc = toVisualWallCol(wc);
                const gx = PAD + vc * STEP;
                const gy = PAD + vr * STEP;

                return (
                  <g key={`groove-${wr}-${wc}`}>
                    {(inputMode === 'pawn' || inputMode === 'wall_H') && (
                      <rect
                        x={gx + 8}
                        y={gy + CELL - 3}
                        width={CELL * 2 + GAP - 16}
                        height={GAP + 6}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredWall({ row: wr, col: wc, orientation: 'H' })}
                        onClick={() => handleWallGrooveClick(wr, wc, 'H', inputMode !== 'pawn')}
                      />
                    )}
                    {(inputMode === 'pawn' || inputMode === 'wall_V') && (
                      <rect
                        x={gx + CELL - 3}
                        y={gy + 8}
                        width={GAP + 6}
                        height={CELL * 2 + GAP - 16}
                        fill="transparent"
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredWall({ row: wr, col: wc, orientation: 'V' })}
                        onClick={() => handleWallGrooveClick(wr, wc, 'V', inputMode !== 'pawn')}
                      />
                    )}
                  </g>
                );
              })
            )}
          </g>
        )}

        {/* Placed walls */}
        {game.walls.map((w, idx) => {
          const isLatest =
            lastMove?.action.type === 'wall' &&
            lastMove.action.wall.row === w.row &&
            lastMove.action.wall.col === w.col &&
            lastMove.action.wall.orientation === w.orientation;

          return (
            <g key={`wall-${idx}-${w.row}-${w.col}-${w.orientation}`} pointerEvents="none">
              {renderWallRect(
                w.row,
                w.col,
                w.orientation,
                highContrast ? '#F8FAFC' : theme.wallColor,
                isLatest ? '#8B5CF6' : theme.wallStroke,
                1,
                isLatest
              )}
            </g>
          );
        })}

        {/* Active wall preview */}
        {activePreview && previewValidation && (
          <g pointerEvents="none">
            {renderWallRect(
              activePreview.row,
              activePreview.col,
              activePreview.orientation,
              previewValidation.valid ? theme.wallPreviewValid : theme.wallPreviewInvalid,
              previewValidation.valid ? '#F8FAFC' : '#FCA5A5',
              0.92,
              true
            )}
          </g>
        )}

        {/* Pawns */}
        {game.players.map((player) => {
          if (player.eliminated) return null;
          const cx = cellX(player.position.col) + CELL / 2;
          const cy = cellY(player.position.row) + CELL / 2;
          const fill = playerColors[player.id] ?? theme.p1Color;
          const isActiveTurn =
            game.status === 'playing' && game.currentPlayerIndex === player.id;

          return (
            <motion.g
              key={`pawn-${player.id}`}
              initial={false}
              animate={{ x: cx, y: cy }}
              transition={
                noMotion
                  ? { duration: 0 }
                  : animIntensity === 'subtle'
                    ? { duration: 0.14 }
                    : { type: 'spring', stiffness: 360, damping: 28 }
              }
              pointerEvents="none"
            >
              {isActiveTurn && (
                <circle
                  cx={0}
                  cy={0}
                  r={21}
                  fill="none"
                  stroke={fill}
                  strokeWidth={highContrast ? 3 : 2.5}
                  opacity={highContrast ? 0.9 : 0.6}
                />
              )}
              {renderPawnGlyph(pawnShape, fill, highContrast ? '#FFFFFF' : '#F8FAFC')}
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
                x={PAD + i * STEP + CELL / 2}
                y={viewSize - 7}
                textAnchor="middle"
                fill={highContrast ? '#F8FAFC' : theme.coordColor}
                fontSize={11}
                fontWeight={highContrast ? 700 : 600}
                fontFamily="JetBrains Mono, monospace"
              >
                {fileChar}
              </text>
              <text
                x={viewSize - 11}
                y={PAD + i * STEP + CELL / 2 + 4}
                textAnchor="middle"
                fill={highContrast ? '#F8FAFC' : theme.coordColor}
                fontSize={11}
                fontWeight={highContrast ? 700 : 600}
                fontFamily="JetBrains Mono, monospace"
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
