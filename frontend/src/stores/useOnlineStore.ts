import { create } from 'zustand';
import { api, APIError } from '../services/api';
import type {
  LobbyStatsDTO,
  MatchHistoryItemDTO,
  MatchmakingTicketDTO,
  OnlineMatchDTO,
  PlayerProfileDTO,
  RoomDTO,
} from '../services/api';
import type { MoveAction, WallOrientation } from '../game-engine/types';
import type { InputMode } from './useGameStore';
import { soundManager } from '../services/sound';
import { useAuthStore } from './useAuthStore';

interface OnlineStoreState {
  // Backend reachability & lobby data
  backendOnline: boolean;
  lobby: LobbyStatsDTO | null;
  leaderboard: PlayerProfileDTO[];
  history: MatchHistoryItemDTO[];

  // Matchmaking & Private room state
  ticket: MatchmakingTicketDTO | null;
  room: RoomDTO | null;

  // Active online / spectator match
  match: OnlineMatchDTO | null;
  clocksMs: number[];
  inputMode: InputMode;
  pendingWall: { row: number; col: number; orientation: WallOrientation } | null;
  submitting: boolean;
  reconnecting: boolean;
  lastAnimatedPly: number;
  errorToast: string | null;
  errorNonce: number;

  // Actions
  fetchLobby: () => Promise<void>;
  fetchLeaderboard: () => Promise<void>;
  fetchHistory: () => Promise<void>;

  startQueue: (mode: 'quick' | 'ranked' | 'four_player', timeSec: number, incSec: number) => Promise<boolean>;
  pollQueue: () => Promise<string | null>;
  cancelQueue: () => Promise<void>;

  createPrivateRoom: (opts: {
    mode?: 'friend' | 'quick' | 'ranked' | 'four_player';
    player_count?: 2 | 4;
    board_size?: 7 | 9 | 11;
    walls_per_player?: number;
    time_control_sec?: number;
    increment_sec?: number;
    is_public?: boolean;
  }) => Promise<RoomDTO | null>;
  joinRoomByCode: (code: string) => Promise<RoomDTO | null>;
  pollRoom: () => Promise<string | null>;
  toggleReady: (ready: boolean) => Promise<string | null>;
  leaveRoom: () => void;

  loadMatch: (matchId: string) => Promise<boolean>;
  pollMatch: () => Promise<void>;
  submitOnlineMove: (action: MoveAction) => Promise<boolean>;
  confirmPendingWall: () => Promise<boolean>;
  resignOnline: () => Promise<void>;
  sendDrawDecision: (decision: 'offer' | 'accept' | 'decline') => Promise<void>;
  requestRematch: () => Promise<void>;
  leaveMatch: () => void;

  setInputMode: (mode: InputMode) => void;
  setPendingWall: (wall: { row: number; col: number; orientation: WallOrientation } | null) => void;
  tickLocalClock: (deltaMs: number) => void;
  clearError: () => void;
}

export const useOnlineStore = create<OnlineStoreState>((set, get) => ({
  backendOnline: true,
  lobby: null,
  leaderboard: [],
  history: [],
  ticket: null,
  room: null,
  match: null,
  clocksMs: [0, 0],
  inputMode: 'pawn',
  pendingWall: null,
  submitting: false,
  reconnecting: false,
  lastAnimatedPly: -1,
  errorToast: null,
  errorNonce: 0,

  fetchLobby: async () => {
    const token = useAuthStore.getState().token;
    try {
      const lobby = await api.lobbyStats(token);
      set({ lobby, backendOnline: true });
    } catch {
      set({ backendOnline: false });
    }
  },

  fetchLeaderboard: async () => {
    try {
      const res = await api.leaderboard();
      set({ leaderboard: res.players });
    } catch {
      // ignore if offline
    }
  },

  fetchHistory: async () => {
    const token = useAuthStore.getState().token;
    if (!token) {
      set({ history: [] });
      return;
    }
    try {
      const res = await api.matchHistory(token);
      set({ history: res.matches });
    } catch {
      // ignore
    }
  },

  startQueue: async (mode, timeSec, incSec) => {
    const auth = useAuthStore.getState();
    let token = auth.token;
    if ((mode === 'quick' || mode === 'four_player') && !token) {
      token = await auth.ensureSession();
    }
    if (!token) {
      set((s) => ({
        errorToast: 'Sign in or create an account to enter Ranked Arena.',
        errorNonce: s.errorNonce + 1,
      }));
      return false;
    }

    try {
      const res = await api.joinQueue(token, {
        mode,
        time_control_sec: timeSec,
        increment_sec: incSec,
      });
      if (res.ticket.status === 'matched' && res.ticket.match) {
        set({
          ticket: null,
          match: res.ticket.match,
          clocksMs: res.ticket.match.clocks_ms,
          errorToast: null,
        });
        return true;
      }
      set({ ticket: res.ticket, errorToast: null });
      return true;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Matchmaking failed.',
        errorNonce: s.errorNonce + 1,
      }));
      return false;
    }
  },

  pollQueue: async () => {
    const { ticket } = get();
    const token = useAuthStore.getState().token;
    if (!ticket || ticket.status !== 'searching' || !token) return null;
    try {
      const res = await api.pollQueue(ticket.id, token);
      if (res.ticket.status === 'matched' && res.ticket.match) {
        set({
          ticket: null,
          match: res.ticket.match,
          clocksMs: res.ticket.match.clocks_ms,
        });
        return res.ticket.match.id;
      }
      if (res.ticket.status === 'cancelled') {
        set({ ticket: null });
        return null;
      }
      set({ ticket: res.ticket });
      return null;
    } catch {
      return null;
    }
  },

  cancelQueue: async () => {
    const { ticket } = get();
    const token = useAuthStore.getState().token;
    set({ ticket: null });
    if (ticket && token) {
      await api.cancelQueue(ticket.id, token).catch(() => undefined);
    }
  },

  createPrivateRoom: async (opts) => {
    const token = await useAuthStore.getState().ensureSession();
    if (!token) return null;
    try {
      const res = await api.createRoom(token, opts);
      set({ room: res.room, errorToast: null });
      return res.room;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Failed to create room.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }
  },

  joinRoomByCode: async (code) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return null;
    const token = await useAuthStore.getState().ensureSession();
    if (!token) return null;
    try {
      const res = await api.joinRoom(clean, token);
      set({ room: res.room, errorToast: null });
      return res.room;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Could not join room.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }
  },

  pollRoom: async () => {
    const { room } = get();
    if (!room) return null;
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getRoom(room.code, token);
      set({ room: res.room });
      if (res.room.status === 'active' && res.room.active_match_id) {
        await get().loadMatch(res.room.active_match_id);
        return res.room.active_match_id;
      }
      return null;
    } catch {
      return null;
    }
  },

  toggleReady: async (ready) => {
    const { room } = get();
    const token = useAuthStore.getState().token;
    if (!room || !token) return null;
    try {
      const res = await api.setRoomReady(room.code, ready, token);
      set({ room: res.room });
      if (res.match) {
        set({
          match: res.match,
          clocksMs: res.match.clocks_ms,
          room: null,
        });
        return res.match.id;
      }
      return null;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Could not update ready state.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }
  },

  leaveRoom: () => set({ room: null }),

  loadMatch: async (matchId) => {
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getMatchState(matchId, undefined, token);
      if (!res.unchanged) {
        set({
          match: res.match,
          clocksMs: res.match.clocks_ms,
          lastAnimatedPly: res.match.state.ply,
          reconnecting: false,
          backendOnline: true,
          room: null,
          ticket: null,
          inputMode: 'pawn',
          pendingWall: null,
          errorToast: null,
        });
        return true;
      }
      return false;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Could not load match.',
        errorNonce: s.errorNonce + 1,
      }));
      return false;
    }
  },

  pollMatch: async () => {
    const { match, submitting } = get();
    if (!match || submitting) return;
    const requestedMatchId = match.id;
    const requestedVersion = match.state_version;
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getMatchState(requestedMatchId, requestedVersion, token);
      const current = get().match;
      // Guard against stale/out-of-order responses
      if (!current || current.id !== requestedMatchId) return;

      if (res.unchanged) {
        set({ clocksMs: res.clocks_ms, backendOnline: true, reconnecting: false });
        return;
      }

      const nextMatch = res.match;
      if (nextMatch.state_version < current.state_version) {
        return;
      }

      // Auto-follow into rematch if both players accepted
      if (nextMatch.rematch_match_id && !nextMatch.is_spectator) {
        await get().loadMatch(nextMatch.rematch_match_id);
        return;
      }

      const prevAnimatedPly = get().lastAnimatedPly;
      let nextAnimatedPly = prevAnimatedPly;
      if (nextMatch.state.ply > prevAnimatedPly) {
        nextAnimatedPly = nextMatch.state.ply;
        const lastMove = nextMatch.state.moveHistory[nextMatch.state.moveHistory.length - 1];
        if (nextMatch.status === 'finished') {
          soundManager.play('win');
        } else if (lastMove) {
          soundManager.play(lastMove.action.type === 'wall' ? 'wall' : 'pawn');
        }
      }

      set({
        match: nextMatch,
        clocksMs: nextMatch.clocks_ms,
        lastAnimatedPly: nextAnimatedPly,
        backendOnline: true,
        reconnecting: false,
      });

      if (nextMatch.status === 'finished') {
        void useAuthStore.getState().refreshProfile();
      }
    } catch {
      set({ backendOnline: false, reconnecting: true });
    }
  },

  submitOnlineMove: async (action) => {
    const { match, submitting } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || submitting || match.is_spectator || match.status !== 'playing') {
      return false;
    }

    set({ submitting: true, errorToast: null });
    try {
      const res = await api.submitMove(match.id, action, match.state_version, token);
      if (res.match.status === 'finished') {
        soundManager.play('win');
        void useAuthStore.getState().refreshProfile();
      } else {
        soundManager.play(action.type === 'wall' ? 'wall' : 'pawn');
      }
      set({
        match: res.match,
        clocksMs: res.match.clocks_ms,
        lastAnimatedPly: res.match.state.ply,
        backendOnline: true,
        reconnecting: false,
        inputMode: 'pawn',
        pendingWall: null,
        submitting: false,
      });
      return true;
    } catch (err) {
      soundManager.play('invalid');
      // Reconcile rejected move with authoritative server state when provided
      const updated =
        err instanceof APIError &&
        typeof err.data === 'object' &&
        err.data &&
        'match' in err.data
          ? (err.data as { match: OnlineMatchDTO }).match
          : null;

      set((s) => ({
        submitting: false,
        match:
          updated && (!s.match || updated.state_version >= s.match.state_version)
            ? updated
            : s.match,
        clocksMs:
          updated && (!s.match || updated.state_version >= s.match.state_version)
            ? updated.clocks_ms
            : s.clocksMs,
        lastAnimatedPly:
          updated && (!s.match || updated.state_version >= s.match.state_version)
            ? updated.state.ply
            : s.lastAnimatedPly,
        pendingWall: null,
        errorToast: err instanceof Error ? err.message : 'Move rejected by server.',
        errorNonce: s.errorNonce + 1,
      }));
      return false;
    }
  },

  confirmPendingWall: async () => {
    const { pendingWall, submitOnlineMove } = get();
    if (!pendingWall) return false;
    return submitOnlineMove({ type: 'wall', wall: pendingWall });
  },

  resignOnline: async () => {
    const { match } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || match.is_spectator) return;
    try {
      const res = await api.resignMatch(match.id, token);
      set({ match: res.match, clocksMs: res.match.clocks_ms });
      void useAuthStore.getState().refreshProfile();
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Could not resign.',
        errorNonce: s.errorNonce + 1,
      }));
    }
  },

  sendDrawDecision: async (decision) => {
    const { match } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || match.is_spectator) return;
    try {
      const res = await api.respondDraw(match.id, decision, token);
      set({ match: res.match, clocksMs: res.match.clocks_ms });
      if (res.match.status === 'finished') {
        void useAuthStore.getState().refreshProfile();
      }
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Draw action failed.',
        errorNonce: s.errorNonce + 1,
      }));
    }
  },

  requestRematch: async () => {
    const { match } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || match.is_spectator) return;
    try {
      const res = await api.requestRematch(match.id, token);
      set({ match: res.match, clocksMs: res.match.clocks_ms });
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Rematch request failed.',
        errorNonce: s.errorNonce + 1,
      }));
    }
  },

  leaveMatch: () => set({ match: null, pendingWall: null, inputMode: 'pawn', errorToast: null }),

  setInputMode: (inputMode) => set({ inputMode, pendingWall: null }),
  setPendingWall: (pendingWall) => set({ pendingWall }),

  tickLocalClock: (deltaMs) => {
    const { match, clocksMs } = get();
    if (!match || match.status !== 'playing' || match.time_control_sec <= 0 || match.state.ply === 0) {
      return;
    }
    const active = match.state.currentPlayerIndex;
    const next = [...clocksMs];
    if (active < next.length) {
      next[active] = Math.max(0, next[active] - deltaMs);
    }
    set({ clocksMs: next });
  },

  clearError: () => set({ errorToast: null }),
}));
