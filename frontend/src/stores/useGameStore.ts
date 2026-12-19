import { create } from 'zustand';
import {
  agreeDraw,
  applyMove,
  createInitialState,
  resignGame,
  timeoutPlayer,
  undoMoves,
  validateMove,
} from '../game-engine';
import type { BoardSize, GameState, MoveAction, WallOrientation } from '../game-engine/types';
import { BOT_PERSONALITIES, type AIDifficulty, type BotPersonality } from '../ai/types';
import { aiClient } from '../services/aiClient';
import { soundManager } from '../services/sound';
import {
  clearSavedOfflineGame,
  loadSavedOfflineGame,
  saveOfflineGame,
  type SavedOfflineGame,
} from '../services/offlineDb';

export type PlayMode = 'computer' | 'local' | 'local_4p' | 'custom';

export interface TimeControl {
  id: string;
  label: string;
  initialSeconds: number; // 0 = untimed
  incrementSeconds: number;
}

export const TIME_CONTROLS: readonly TimeControl[] = [
  { id: 'untimed', label: 'No Clock', initialSeconds: 0, incrementSeconds: 0 },
  { id: '1+0', label: '1 + 0 Bullet', initialSeconds: 60, incrementSeconds: 0 },
  { id: '3+2', label: '3 + 2 Blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+3', label: '5 + 3 Rapid', initialSeconds: 300, incrementSeconds: 3 },
  { id: '10+5', label: '10 + 5 Classical', initialSeconds: 600, incrementSeconds: 5 },
] as const;

export type ArcadeModifier = 'standard' | 'fog_of_war' | 'fortress';

export interface MatchSetup {
  mode: PlayMode;
  playerCount: 2 | 4;
  boardSize: BoardSize;
  wallsPerPlayer: number;
  aiDifficulty: AIDifficulty;
  aiPersonality?: BotPersonality;
  arcadeModifier?: ArcadeModifier;
  aiSlots: boolean[];
  timeControl: TimeControl;
  player1Name: string;
  player2Name: string;
  playerNames?: string[];
}

export type InputMode = 'pawn' | 'wall_H' | 'wall_V';

interface GameStoreState {
  setup: MatchSetup;
  game: GameState;
  inputMode: InputMode;
  pendingWall: { row: number; col: number; orientation: WallOrientation } | null;
  clocksMs: number[];
  isAIThinking: boolean;
  aiMeta: { depth: number; nodes: number; elapsedMs: number } | null;
  errorToast: string | null;
  errorNonce: number;
  startedAtMs: number;
  finishedAtMs: number | null;
  savedGameMeta: { mode: PlayMode; ply: number; playerCount: number; savedAt: number } | null;

  startMatch: (partial?: Partial<MatchSetup>) => void;
  startCustomState: (customGame: GameState, aiDifficulty?: AIDifficulty) => void;
  checkSavedGame: () => Promise<void>;
  resumeSavedGame: () => Promise<boolean>;
  discardSavedGame: () => Promise<void>;
  setInputMode: (mode: InputMode) => void;
  setPendingWall: (wall: { row: number; col: number; orientation: WallOrientation } | null) => void;
  submitMove: (action: MoveAction) => boolean;
  confirmPendingWall: () => boolean;
  undo: () => void;
  resign: (playerId?: number) => void;
  draw: () => void;
  rematch: () => void;
  tickClock: (deltaMs: number) => void;
  clearError: () => void;
}

const DEFAULT_SETUP: MatchSetup = {
  mode: 'computer',
  playerCount: 2,
  boardSize: 9,
  wallsPerPlayer: 10,
  aiDifficulty: 'casual',
  aiPersonality: 'balanced',
  arcadeModifier: 'standard',
  aiSlots: [false, true],
  timeControl: TIME_CONTROLS[0],
  player1Name: 'You',
  player2Name: 'PathBot · Casual',
};

function buildInitialGame(setup: MatchSetup): GameState {
  const names =
    setup.playerCount === 4
      ? setup.playerNames ?? [
          setup.aiSlots[0] ? 'Bot South' : 'South (P1)',
          setup.aiSlots[1] ? 'Bot North' : 'North (P2)',
          setup.aiSlots[2] ? 'Bot West' : 'West (P3)',
          setup.aiSlots[3] ? 'Bot East' : 'East (P4)',
        ]
      : [setup.player1Name, setup.player2Name];

  const state = createInitialState({
    boardSize: setup.boardSize,
    playerCount: setup.playerCount,
    wallsPerPlayer: setup.wallsPerPlayer,
    playerNames: names,
  });

  state.players.forEach((p, idx) => {
    if (setup.mode === 'computer') {
      p.isAI = idx === 1;
    } else if (setup.mode === 'local_4p') {
      p.isAI = Boolean(setup.aiSlots[idx]);
    } else {
      p.isAI = false;
    }
  });
  return state;
}

function persistState(setup: MatchSetup, game: GameState, clocksMs: number[]) {
  if (game.status === 'finished') {
    void clearSavedOfflineGame('active_offline_game');
    return;
  }
  if (game.ply === 0) return;
  const record: SavedOfflineGame = {
    id: 'active_offline_game',
    mode: setup.mode,
    aiDifficulty: setup.aiDifficulty,
    aiSlots: setup.aiSlots,
    autoRotateBoard: false,
    timeControlSeconds: setup.timeControl.initialSeconds,
    incrementSeconds: setup.timeControl.incrementSeconds,
    clocksMs,
    game,
    savedAt: Date.now(),
  };
  void saveOfflineGame(record);
}

export const useGameStore = create<GameStoreState>((set, get) => {
  const triggerAITurnIfNeeded = () => {
    const { setup, game } = get();
    if (game.status !== 'playing') return;
    const activePlayer = game.players[game.currentPlayerIndex];
    if (!activePlayer?.isAI || activePlayer.eliminated) return;

    set({ isAIThinking: true });
    const snapshotPly = game.ply;

    // For 4-player bots, use fast casual/shortest-path heuristic if difficulty is advanced/expert
    const effectiveDiff: AIDifficulty =
      game.players.length === 4 && (setup.aiDifficulty === 'advanced' || setup.aiDifficulty === 'expert')
        ? 'intermediate'
        : setup.aiDifficulty;

    const minDelay = effectiveDiff === 'beginner' || effectiveDiff === 'casual' ? 280 : 180;
    const startT = performance.now();

    aiClient
      .requestMove(game, effectiveDiff, effectiveDiff === 'expert' ? 1100 : 700, setup.aiPersonality ?? 'balanced')
      .then((res) => {
        const elapsed = performance.now() - startT;
        const wait = Math.max(0, minDelay - elapsed);
        setTimeout(() => {
          const latest = get();
          if (latest.game.ply !== snapshotPly || latest.game.status !== 'playing') {
            set({ isAIThinking: false });
            return;
          }
          const nextGame = applyMove(latest.game, res.move);
          const nextClocks = [...latest.clocksMs];
          if (latest.setup.timeControl.initialSeconds > 0) {
            nextClocks[latest.game.currentPlayerIndex] +=
              latest.setup.timeControl.incrementSeconds * 1000;
          }

          if (nextGame.status === 'finished') {
            aiClient.cancelAll();
          } else {
            soundManager.play(res.move.type === 'wall' ? 'wall' : 'pawn');
          }

          persistState(latest.setup, nextGame, nextClocks);
          set({
            game: nextGame,
            clocksMs: nextClocks,
            isAIThinking: false,
            ...(nextGame.status === 'finished' ? { finishedAtMs: Date.now(), pendingWall: null, inputMode: 'pawn' as const } : {}),
            aiMeta: {
              depth: res.depthReached,
              nodes: res.nodesEvaluated,
              elapsedMs: res.elapsedMs,
            },
            savedGameMeta:
              nextGame.status === 'playing'
                ? {
                    mode: latest.setup.mode,
                    ply: nextGame.ply,
                    playerCount: nextGame.players.length,
                    savedAt: Date.now(),
                  }
                : null,
          });

          // Chain next AI turn if multiple 4-player bot slots are consecutive
          if (nextGame.status === 'playing' && nextGame.players[nextGame.currentPlayerIndex]?.isAI) {
            triggerAITurnIfNeeded();
          }
        }, wait);
      })
      .catch(() => {
        set({ isAIThinking: false });
      });
  };

  return {
    setup: DEFAULT_SETUP,
    game: buildInitialGame(DEFAULT_SETUP),
    inputMode: 'pawn',
    pendingWall: null,
    clocksMs: [0, 0],
    isAIThinking: false,
    aiMeta: null,
    errorToast: null,
    errorNonce: 0,
    startedAtMs: Date.now(),
    finishedAtMs: null,
    savedGameMeta: null,

    checkSavedGame: async () => {
      const saved = await loadSavedOfflineGame('active_offline_game');
      if (saved && saved.game.status === 'playing' && saved.game.ply > 0) {
        set({
          savedGameMeta: {
            mode: saved.mode,
            ply: saved.game.ply,
            playerCount: saved.game.players.length,
            savedAt: saved.savedAt,
          },
        });
      } else {
        set({ savedGameMeta: null });
      }
    },

    resumeSavedGame: async () => {
      const saved = await loadSavedOfflineGame('active_offline_game');
      if (!saved || saved.game.status !== 'playing') return false;
      aiClient.cancelAll();
      const tc =
        TIME_CONTROLS.find(
          (t) =>
            t.initialSeconds === saved.timeControlSeconds &&
            t.incrementSeconds === saved.incrementSeconds
        ) ?? {
          id: 'custom',
          label: `${Math.round(saved.timeControlSeconds / 60)}+${saved.incrementSeconds}`,
          initialSeconds: saved.timeControlSeconds,
          incrementSeconds: saved.incrementSeconds,
        };

      const restoredSetup: MatchSetup = {
        mode: saved.mode,
        playerCount: saved.game.players.length === 4 ? 4 : 2,
        boardSize: saved.game.boardSize,
        wallsPerPlayer: saved.game.players.length === 4 ? 5 : 10,
        aiDifficulty: saved.aiDifficulty,
        aiSlots: saved.aiSlots,
        timeControl: tc,
        player1Name: saved.game.players[0]?.name ?? 'Player 1',
        player2Name: saved.game.players[1]?.name ?? 'Player 2',
        playerNames: saved.game.players.map((p) => p.name),
      };

      set({
        setup: restoredSetup,
        game: saved.game,
        clocksMs: saved.clocksMs,
        inputMode: 'pawn',
        pendingWall: null,
        isAIThinking: false,
        errorToast: null,
      });

      if (saved.game.players[saved.game.currentPlayerIndex]?.isAI) {
        triggerAITurnIfNeeded();
      }
      return true;
    },

    discardSavedGame: async () => {
      await clearSavedOfflineGame('active_offline_game');
      set({ savedGameMeta: null });
    },

    startMatch: (partial) => {
      aiClient.cancelAll();
      const prev = get().setup;
      const merged: MatchSetup = { ...prev, ...partial };
      if (partial?.arcadeModifier === 'fortress' && partial?.wallsPerPlayer === undefined) {
        merged.wallsPerPlayer = 14;
      } else if (partial?.arcadeModifier === 'standard' && partial?.wallsPerPlayer === undefined && prev.wallsPerPlayer === 14) {
        merged.wallsPerPlayer = merged.boardSize === 7 ? 6 : 10;
      }

      if (merged.mode === 'local_4p') {
        merged.playerCount = 4;
        if (partial?.wallsPerPlayer === undefined) merged.wallsPerPlayer = 5;
        if (!partial?.aiSlots) merged.aiSlots = [false, false, false, false];
      } else {
        merged.playerCount = partial?.playerCount ?? 2;
        if (merged.mode === 'computer' && !partial?.player2Name) {
          const diffLabel = merged.aiDifficulty.charAt(0).toUpperCase() + merged.aiDifficulty.slice(1);
          const persMeta = BOT_PERSONALITIES.find((p) => p.id === (merged.aiPersonality ?? 'balanced'));
          merged.player1Name = 'You';
          merged.player2Name =
            merged.aiPersonality && merged.aiPersonality !== 'balanced' && persMeta
              ? `PathBot · ${persMeta.shortLabel}`
              : `PathBot · ${diffLabel}`;
          merged.aiSlots = [false, true];
        } else if (merged.mode === 'local' && !partial?.player2Name) {
          merged.player1Name = partial?.player1Name ?? 'Player 1';
          merged.player2Name = partial?.player2Name ?? 'Player 2';
          merged.aiSlots = [false, false];
        }
      }

      const initialMs = merged.timeControl.initialSeconds * 1000;
      const nextGame = buildInitialGame(merged);
      const clocks = Array.from({ length: merged.playerCount }, () => initialMs);

      set({
        setup: merged,
        game: nextGame,
        inputMode: 'pawn',
        pendingWall: null,
        clocksMs: clocks,
        isAIThinking: false,
        aiMeta: null,
        errorToast: null,
        startedAtMs: Date.now(),
        finishedAtMs: null,
      });

      if (nextGame.players[0]?.isAI) {
        triggerAITurnIfNeeded();
      }
    },

    startCustomState: (customGame, aiDifficulty = 'advanced') => {
      aiClient.cancelAll();
      const playerCount: 2 | 4 = customGame.players.length === 4 ? 4 : 2;
      const aiSlots = playerCount === 4 ? [false, true, true, true] : [false, true];
      const cloned: GameState = {
        ...customGame,
        status: 'playing',
        winnerId: null,
        winReason: null,
        moveHistory: [],
        players: customGame.players.map((p, idx) => ({
          ...p,
          isAI: aiSlots[idx],
          name: idx === 0 ? 'You' : `PathBot · ${aiDifficulty.charAt(0).toUpperCase() + aiDifficulty.slice(1)}`,
        })),
      };
      const customSetup: MatchSetup = {
        mode: playerCount === 4 ? 'local_4p' : 'computer',
        playerCount,
        boardSize: cloned.boardSize,
        wallsPerPlayer: Math.max(...cloned.players.map((p) => p.wallsRemaining), 5),
        aiDifficulty,
        aiSlots,
        timeControl: TIME_CONTROLS[0],
        player1Name: 'You',
        player2Name: cloned.players[1]?.name ?? 'PathBot',
      };
      set({
        setup: customSetup,
        game: cloned,
        inputMode: 'pawn',
        pendingWall: null,
        clocksMs: Array.from({ length: playerCount }, () => 0),
        isAIThinking: false,
        aiMeta: null,
        errorToast: null,
        startedAtMs: Date.now(),
        finishedAtMs: null,
      });
      if (cloned.players[cloned.currentPlayerIndex]?.isAI) {
        triggerAITurnIfNeeded();
      }
    },

    setInputMode: (inputMode) => set({ inputMode, pendingWall: null }),

    setPendingWall: (pendingWall) => set({ pendingWall }),

    submitMove: (action) => {
      const { game, isAIThinking, setup, clocksMs } = get();
      if (isAIThinking) return false;
      if (game.status !== 'playing') return false;
      if (game.players[game.currentPlayerIndex]?.isAI) {
        return false;
      }

      const check = validateMove(game, action);
      if (!check.valid) {
        soundManager.play('invalid');
        set((s) => ({
          errorToast: check.reason ?? 'Illegal move.',
          errorNonce: s.errorNonce + 1,
        }));
        return false;
      }

      const moverId = game.currentPlayerIndex;
      const nextGame = applyMove(game, action);
      const nextClocks = [...clocksMs];
      if (setup.timeControl.initialSeconds > 0) {
        nextClocks[moverId] += setup.timeControl.incrementSeconds * 1000;
      }

      if (nextGame.status === 'finished') {
        aiClient.cancelAll();
      } else {
        soundManager.play(action.type === 'wall' ? 'wall' : 'pawn');
      }

      persistState(setup, nextGame, nextClocks);
      set({
        game: nextGame,
        clocksMs: nextClocks,
        pendingWall: null,
        inputMode: 'pawn',
        errorToast: null,
        ...(nextGame.status === 'finished' ? { finishedAtMs: Date.now() } : {}),
        savedGameMeta:
          nextGame.status === 'playing'
            ? {
                mode: setup.mode,
                ply: nextGame.ply,
                playerCount: nextGame.players.length,
                savedAt: Date.now(),
              }
            : null,
      });

      if (nextGame.status === 'playing' && nextGame.players[nextGame.currentPlayerIndex]?.isAI) {
        triggerAITurnIfNeeded();
      }
      return true;
    },

    confirmPendingWall: () => {
      const { pendingWall, submitMove } = get();
      if (!pendingWall) return false;
      return submitMove({ type: 'wall', wall: pendingWall });
    },

    undo: () => {
      const { game, setup, clocksMs } = get();
      if (game.moveHistory.length === 0) return;
      aiClient.cancelAll();
      const steps =
        setup.mode === 'computer' &&
        !game.players[game.currentPlayerIndex]?.isAI &&
        game.moveHistory.length >= 2
          ? 2
          : 1;
      const undone = undoMoves(game, steps);
      soundManager.play('undo');
      persistState(setup, undone, clocksMs);
      set({
        game: undone,
        isAIThinking: false,
        pendingWall: null,
        errorToast: null,
      });
    },

    resign: (playerId) => {
      const { game, setup, clocksMs } = get();
      if (game.status !== 'playing') return;
      aiClient.cancelAll();
      const target = playerId ?? game.currentPlayerIndex;
      const next = resignGame(game, target);
      persistState(setup, next, clocksMs);
      set({
        game: next,
        isAIThinking: false,
        pendingWall: null,
        inputMode: 'pawn',
        ...(next.status === 'finished' ? { finishedAtMs: Date.now() } : {}),
        savedGameMeta: next.status === 'finished' ? null : get().savedGameMeta,
      });
      if (next.status === 'playing' && next.players[next.currentPlayerIndex]?.isAI) {
        triggerAITurnIfNeeded();
      }
    },

    draw: () => {
      const { game, setup, clocksMs } = get();
      if (game.status !== 'playing') return;
      aiClient.cancelAll();
      const next = agreeDraw(game);
      persistState(setup, next, clocksMs);
      set({
        game: next,
        isAIThinking: false,
        pendingWall: null,
        inputMode: 'pawn',
        finishedAtMs: Date.now(),
        savedGameMeta: null,
      });
    },

    rematch: () => {
      const { setup, startMatch } = get();
      void clearSavedOfflineGame('active_offline_game');
      startMatch(setup);
    },

    tickClock: (deltaMs) => {
      const { game, setup, clocksMs } = get();
      if (game.status !== 'playing' || setup.timeControl.initialSeconds <= 0) return;
      if (game.ply === 0) return;

      const active = game.currentPlayerIndex;
      const remaining = Math.max(0, clocksMs[active] - deltaMs);
      const nextClocks = [...clocksMs];
      nextClocks[active] = remaining;

      if (remaining === 0) {
        aiClient.cancelAll();
        const next = timeoutPlayer(game, active);
        persistState(setup, next, nextClocks);
        set({
          clocksMs: nextClocks,
          game: next,
          isAIThinking: false,
          pendingWall: null,
          inputMode: 'pawn',
          ...(next.status === 'finished' ? { finishedAtMs: Date.now() } : {}),
        });
        if (next.status === 'playing' && next.players[next.currentPlayerIndex]?.isAI) {
          triggerAITurnIfNeeded();
        }
      } else {
        set({ clocksMs: nextClocks });
      }
    },

    clearError: () => set({ errorToast: null }),
  };
});
