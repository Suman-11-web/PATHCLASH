import { create } from 'zustand';
import { api, APIError } from '../services/api';
import type {
  LobbyStatsDTO,
  MatchHistoryItemDTO,
  MatchReactionDTO,
  MatchmakingTicketDTO,
  OnlineMatchDTO,
  PlayerProfileDTO,
  RoomDTO,
} from '../services/api';
import type { MoveAction, WallOrientation } from '../game-engine/types';
import type { InputMode } from './useGameStore';
import { soundManager } from '../services/sound';
import { debugLog } from '../services/debug';
import { useAuthStore } from './useAuthStore';

interface OnlineStoreState {
  // Backend reachability & lobby data
  backendOnline: boolean;
  lobby: LobbyStatsDTO | null;
  leaderboard: PlayerProfileDTO[];
  history: MatchHistoryItemDTO[];

  // Matchmaking & Private room state
  ticket: MatchmakingTicketDTO | null;
  queueJoining: boolean;
  room: RoomDTO | null;

  // Active online / spectator match
  match: OnlineMatchDTO | null;
  clocksMs: number[];
  reactions: MatchReactionDTO[];
  lastReactionSeq: number;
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

  startQueue: (mode: 'quick' | 'ranked' | 'four_player', timeSec: number, incSec: number) => Promise<string | null>;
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
  heartbeatRoom: () => Promise<string | null>;
  toggleReady: (ready: boolean) => Promise<string | null>;
  startRoomNow: () => Promise<string | null>;
  leaveRoom: () => Promise<void>;
  checkActiveSession: () => Promise<{ matchId: string | null; roomCode: string | null }>;

  loadMatch: (matchId: string) => Promise<boolean>;
  pollMatch: () => Promise<void>;
  submitOnlineMove: (action: MoveAction) => Promise<boolean>;
  confirmPendingWall: () => Promise<boolean>;
  resignOnline: () => Promise<void>;
  sendDrawDecision: (decision: 'offer' | 'accept' | 'decline') => Promise<void>;
  requestRematch: (action?: 'request' | 'accept' | 'decline' | 'cancel') => Promise<void>;
  acceptRematch: () => Promise<void>;
  declineRematch: () => Promise<void>;
  cancelRematch: () => Promise<void>;
  sendReaction: (emoji: string, label?: string) => Promise<void>;
  leaveMatch: () => void;

  setInputMode: (mode: InputMode) => void;
  setPendingWall: (wall: { row: number; col: number; orientation: WallOrientation } | null) => void;
  tickLocalClock: (deltaMs: number) => void;
  clearError: () => void;
}

// Module-level in-flight deduplication locks & backoff trackers to prevent polling pileups
let inFlightLobby = false;
let inFlightQueue = false;
let inFlightRoom = false;
let inFlightHeartbeat = false;
let inFlightMatch = false;
let queueErrorBackoffUntil = 0;
let queueConsecutiveErrors = 0;
let matchErrorBackoffUntil = 0;
let matchConsecutiveErrors = 0;

export const useOnlineStore = create<OnlineStoreState>((set, get) => ({
  backendOnline: true,
  lobby: null,
  leaderboard: [],
  history: [],
  ticket: null,
  queueJoining: false,
  room: null,
  match: null,
  clocksMs: [0, 0],
  reactions: [],
  lastReactionSeq: 0,
  inputMode: 'pawn',
  pendingWall: null,
  submitting: false,
  reconnecting: false,
  lastAnimatedPly: -1,
  errorToast: null,
  errorNonce: 0,

  fetchLobby: async () => {
    if (inFlightLobby) return;
    inFlightLobby = true;
    const token = useAuthStore.getState().token;
    try {
      const lobby = await api.lobbyStats(token);
      set({ lobby, backendOnline: true });
    } catch {
      set({ backendOnline: false });
    } finally {
      inFlightLobby = false;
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
    if (get().queueJoining) {
      debugLog('matchmaking', 'startQueue_ignored_in_flight', { mode, timeSec, incSec });
      return null;
    }
    set({ queueJoining: true, errorToast: null });

    const auth = useAuthStore.getState();
    let token = auth.token;
    if (!token) {
      token = await auth.ensureSession();
    }
    if (!token) {
      set((s) => ({
        queueJoining: false,
        errorToast: 'Unable to start a matchmaking session. Please check your connection and try again.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }

    try {
      debugLog('matchmaking', 'startQueue_request', { mode, timeSec, incSec });
      const res = await api.joinQueue(token, {
        mode,
        time_control_sec: timeSec,
        increment_sec: incSec,
      });
      if (res.ticket.status === 'matched' && res.ticket.match) {
        debugLog('matchmaking', 'startQueue_matched_immediately', {
          matchId: res.ticket.match.id,
          viewerSeat: res.ticket.match.viewer_seat,
          players: res.ticket.match.players.map((p) => p.display_name),
        });
        set({
          ticket: null,
          room: null,
          queueJoining: false,
          match: res.ticket.match,
          clocksMs: res.ticket.match.clocks_ms,
          lastAnimatedPly: res.ticket.match.state.ply,
          inputMode: 'pawn',
          pendingWall: null,
          reconnecting: false,
          backendOnline: true,
          errorToast: null,
        });
        return res.ticket.match.id;
      }
      debugLog('matchmaking', 'startQueue_searching', {
        ticketId: res.ticket.id,
        mode: res.ticket.mode,
      });
      set({ ticket: res.ticket, queueJoining: false, errorToast: null });
      return null;
    } catch (err) {
      debugLog('matchmaking', 'startQueue_failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      set((s) => ({
        queueJoining: false,
        errorToast: err instanceof Error ? err.message : 'Matchmaking failed.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }
  },

  pollQueue: async () => {
    if (inFlightQueue) return null;
    const now = Date.now();
    if (now < queueErrorBackoffUntil) return null;
    const { ticket } = get();
    const token = useAuthStore.getState().token;
    if (!ticket || ticket.status !== 'searching' || !token) return null;
    inFlightQueue = true;
    try {
      const res = await api.pollQueue(ticket.id, token);
      queueConsecutiveErrors = 0;
      queueErrorBackoffUntil = 0;
      if (res.ticket.status === 'matched' && res.ticket.match) {
        debugLog('matchmaking', 'pollQueue_matched', {
          ticketId: ticket.id,
          matchId: res.ticket.match.id,
          viewerSeat: res.ticket.match.viewer_seat,
          players: res.ticket.match.players.map((p) => p.display_name),
        });
        set({
          ticket: null,
          room: null,
          match: res.ticket.match,
          clocksMs: res.ticket.match.clocks_ms,
          lastAnimatedPly: res.ticket.match.state.ply,
          inputMode: 'pawn',
          pendingWall: null,
          reconnecting: false,
          backendOnline: true,
          errorToast: null,
        });
        return res.ticket.match.id;
      }
      if (res.ticket.status === 'cancelled') {
        debugLog('matchmaking', 'pollQueue_cancelled_by_server', { ticketId: ticket.id });
        set({ ticket: null });
        return null;
      }
      set({ ticket: res.ticket });
      return null;
    } catch (err) {
      queueConsecutiveErrors = Math.min(queueConsecutiveErrors + 1, 4);
      queueErrorBackoffUntil = Date.now() + 1000 * Math.pow(2, queueConsecutiveErrors - 1);
      debugLog('matchmaking', 'pollQueue_error', {
        ticketId: ticket.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    } finally {
      inFlightQueue = false;
    }
  },

  cancelQueue: async () => {
    const { ticket } = get();
    const token = useAuthStore.getState().token;
    set({ ticket: null, queueJoining: false });
    if (ticket && token) {
      debugLog('matchmaking', 'cancelQueue', { ticketId: ticket.id });
      await api.cancelQueue(ticket.id, token).catch(() => undefined);
    }
  },

  createPrivateRoom: async (opts) => {
    const token = await useAuthStore.getState().ensureSession();
    if (!token) return null;
    try {
      const res = await api.createRoom(token, opts);
      debugLog('room', 'created', { code: res.room.code, mode: res.room.mode });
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
      debugLog('room', 'joined', { code: res.room.code, hasMatch: Boolean(res.match) });
      if (res.match) {
        set({
          room: res.room,
          match: res.match,
          clocksMs: res.match.clocks_ms,
          lastAnimatedPly: res.match.state.ply,
          inputMode: 'pawn',
          pendingWall: null,
          errorToast: null,
        });
      } else {
        set({ room: res.room, errorToast: null });
      }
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
    if (inFlightRoom) return null;
    const { room } = get();
    if (!room) return null;
    inFlightRoom = true;
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getRoom(room.code, token);
      set({ room: res.room, backendOnline: true });
      const isStarted =
        res.room.status === 'started' ||
        res.room.status === 'active' ||
        res.room.room_state === 'STARTED';
      if (isStarted && res.room.active_match_id) {
        await get().loadMatch(res.room.active_match_id);
        return res.room.active_match_id;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightRoom = false;
    }
  },

  heartbeatRoom: async () => {
    if (inFlightHeartbeat) return null;
    const { room } = get();
    const token = useAuthStore.getState().token;
    if (!room || !token) return null;
    inFlightHeartbeat = true;
    try {
      const res = await api.heartbeatRoom(room.code, token);
      set({ room: res.room, backendOnline: true });
      if (res.match) {
        set({
          match: res.match,
          clocksMs: res.match.clocks_ms,
          lastAnimatedPly: res.match.state.ply,
          room: null,
        });
        return res.match.id;
      }
      const isStarted =
        res.room.status === 'started' ||
        res.room.status === 'active' ||
        res.room.room_state === 'STARTED';
      if (isStarted && res.room.active_match_id) {
        await get().loadMatch(res.room.active_match_id);
        return res.room.active_match_id;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightHeartbeat = false;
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
          lastAnimatedPly: res.match.state.ply,
          room: null,
        });
        return res.match.id;
      }
      const isStarted =
        res.room.status === 'started' ||
        res.room.status === 'active' ||
        res.room.room_state === 'STARTED';
      if (isStarted && res.room.active_match_id) {
        await get().loadMatch(res.room.active_match_id);
        return res.room.active_match_id;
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

  startRoomNow: async () => {
    const { room } = get();
    const token = useAuthStore.getState().token;
    if (!room || !token) return null;
    try {
      const res = await api.startRoom(room.code, token);
      set({ room: res.room });
      if (res.match) {
        set({
          match: res.match,
          clocksMs: res.match.clocks_ms,
          lastAnimatedPly: res.match.state.ply,
          room: null,
        });
        return res.match.id;
      }
      return null;
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Could not start room.',
        errorNonce: s.errorNonce + 1,
      }));
      return null;
    }
  },

  leaveRoom: async () => {
    const { room } = get();
    const token = useAuthStore.getState().token;
    set({ room: null });
    if (room && token) {
      try {
        await api.leaveRoom(room.code, token);
      } catch {
        // Best-effort server leave; disconnect grace also reconciles
      }
    }
  },

  checkActiveSession: async () => {
    const token = useAuthStore.getState().token;
    if (!token) return { matchId: null, roomCode: null };
    try {
      const res = await api.activeSession(token);
      if (res.active_match) {
        debugLog('session', 'recovered_active_match', { matchId: res.active_match.id });
        set({
          match: res.active_match,
          clocksMs: res.active_match.clocks_ms,
          lastAnimatedPly: res.active_match.state.ply,
          room: null,
          ticket: null,
          inputMode: 'pawn',
          pendingWall: null,
          backendOnline: true,
        });
        return { matchId: res.active_match.id, roomCode: null };
      }
      if (res.active_match_id) {
        debugLog('session', 'loading_active_match_by_id', { matchId: res.active_match_id });
        const loaded = await get().loadMatch(res.active_match_id);
        if (loaded) return { matchId: res.active_match_id, roomCode: null };
      }
      if (res.active_room) {
        debugLog('session', 'recovered_active_room', { code: res.active_room.code });
        set({ room: res.active_room, backendOnline: true });
        return { matchId: null, roomCode: res.active_room.code };
      }
      if (res.active_ticket && res.active_ticket.status === 'searching') {
        debugLog('session', 'recovered_active_ticket', { ticketId: res.active_ticket.id });
        set({ ticket: res.active_ticket, backendOnline: true });
      }
      return { matchId: null, roomCode: null };
    } catch {
      return { matchId: null, roomCode: null };
    }
  },

  loadMatch: async (matchId) => {
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getMatchState(matchId, undefined, token);
      if (!res.unchanged) {
        const incoming = res.match.reactions ?? [];
        const maxSeq = incoming.reduce((m, r) => Math.max(m, r.seq), 0);
        set({
          match: res.match,
          clocksMs: res.match.clocks_ms,
          reactions: incoming,
          lastReactionSeq: maxSeq,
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
    if (inFlightMatch) return;
    if (Date.now() < matchErrorBackoffUntil) return;
    const { match, submitting, lastReactionSeq } = get();
    if (!match || submitting) return;
    inFlightMatch = true;
    const requestedMatchId = match.id;
    const requestedVersion = match.state_version;
    const token = useAuthStore.getState().token;
    try {
      const res = await api.getMatchState(requestedMatchId, requestedVersion, token, lastReactionSeq);
      matchConsecutiveErrors = 0;
      matchErrorBackoffUntil = 0;
      const current = get().match;
      // Guard against stale/out-of-order responses
      if (!current || current.id !== requestedMatchId) return;

      const mergeReactions = (incoming: MatchReactionDTO[] | undefined) => {
        if (!incoming || incoming.length === 0) return {};
        const prev = get().reactions;
        const existingSeqs = new Set(prev.map((r) => r.seq));
        const fresh = incoming.filter((r) => !existingSeqs.has(r.seq));
        if (fresh.length === 0) return {};
        const merged = [...prev, ...fresh].slice(-24);
        const maxSeq = merged.reduce((m, r) => Math.max(m, r.seq), get().lastReactionSeq);
        return { reactions: merged, lastReactionSeq: maxSeq };
      };

      if (res.unchanged) {
        set({
          clocksMs: res.clocks_ms,
          backendOnline: true,
          reconnecting: false,
          ...mergeReactions(res.reactions),
        });
        return;
      }

      const nextMatch = res.match;
      if (nextMatch.state_version < current.state_version) {
        return;
      }

      // Auto-follow into rematch if all participants accepted
      if (nextMatch.rematch_match_id && !nextMatch.is_spectator) {
        await get().loadMatch(nextMatch.rematch_match_id);
        return;
      }

      const prevAnimatedPly = get().lastAnimatedPly;
      let nextAnimatedPly = prevAnimatedPly;
      if (nextMatch.state.ply > prevAnimatedPly) {
        nextAnimatedPly = nextMatch.state.ply;
        const lastMove = nextMatch.state.moveHistory[nextMatch.state.moveHistory.length - 1];
        if (nextMatch.status === 'playing' && lastMove) {
          soundManager.play(lastMove.action.type === 'wall' ? 'wall' : 'pawn');
        }
      }

      const isTerminal = nextMatch.status !== 'playing';
      set({
        match: nextMatch,
        clocksMs: nextMatch.clocks_ms,
        lastAnimatedPly: nextAnimatedPly,
        backendOnline: true,
        reconnecting: false,
        ...mergeReactions(nextMatch.reactions),
        ...(isTerminal ? { inputMode: 'pawn' as const, pendingWall: null } : {}),
      });

      if (isTerminal) {
        void useAuthStore.getState().refreshProfile();
      }
    } catch {
      matchConsecutiveErrors = Math.min(matchConsecutiveErrors + 1, 4);
      matchErrorBackoffUntil = Date.now() + 1000 * Math.pow(2, matchConsecutiveErrors - 1);
      set({ backendOnline: false, reconnecting: true });
    } finally {
      inFlightMatch = false;
    }
  },

  submitOnlineMove: async (action) => {
    const { match, submitting } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || submitting || match.is_spectator || match.status !== 'playing') {
      return false;
    }

    const clientActionId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `act-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    set({ submitting: true, errorToast: null });
    try {
      const res = await api.submitMove(match.id, action, match.state_version, token, clientActionId);
      if (res.match.status !== 'playing') {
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
      set({ match: res.match, clocksMs: res.match.clocks_ms, inputMode: 'pawn', pendingWall: null });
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
      set({
        match: res.match,
        clocksMs: res.match.clocks_ms,
        ...(res.match.status !== 'playing' ? { inputMode: 'pawn' as const, pendingWall: null } : {}),
      });
      if (res.match.status !== 'playing') {
        void useAuthStore.getState().refreshProfile();
      }
    } catch (err) {
      set((s) => ({
        errorToast: err instanceof Error ? err.message : 'Draw action failed.',
        errorNonce: s.errorNonce + 1,
      }));
    }
  },

  requestRematch: async (action = 'request') => {
    const { match } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || match.is_spectator) return;
    try {
      const res = await api.requestRematch(match.id, token, action);
      set({
        match: res.match,
        clocksMs: res.match.clocks_ms,
        lastAnimatedPly: res.match.state.ply,
        inputMode: 'pawn',
        pendingWall: null,
        errorToast: null,
      });
    } catch (err) {
      const updated =
        err instanceof APIError &&
        typeof err.data === 'object' &&
        err.data &&
        'match' in err.data
          ? (err.data as { match: OnlineMatchDTO }).match
          : null;
      set((s) => ({
        match: updated ?? s.match,
        errorToast: err instanceof Error ? err.message : 'Rematch action failed.',
        errorNonce: s.errorNonce + 1,
      }));
    }
  },

  acceptRematch: async () => get().requestRematch('accept'),
  declineRematch: async () => get().requestRematch('decline'),
  cancelRematch: async () => get().requestRematch('cancel'),

  sendReaction: async (emoji, label = '') => {
    const { match } = get();
    const token = useAuthStore.getState().token;
    if (!match || !token || match.is_spectator) return;
    try {
      const res = await api.sendMatchReaction(match.id, emoji, label, token);
      set((s) => {
        if (s.reactions.some((r) => r.seq === res.reaction.seq)) return s;
        return {
          reactions: [...s.reactions, res.reaction].slice(-24),
          lastReactionSeq: Math.max(s.lastReactionSeq, res.reaction.seq),
        };
      });
    } catch {
      // Non-blocking: ignore transient reaction errors
    }
  },

  leaveMatch: () =>
    set({ match: null, reactions: [], lastReactionSeq: 0, pendingWall: null, inputMode: 'pawn', errorToast: null }),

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
