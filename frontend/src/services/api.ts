import type { GameState, MoveAction } from '../game-engine/types';
import { debugLog } from './debug';

export interface DivisionDTO {
  id: string;
  label: string;
  color: string;
}

export interface PlayerPrivacyDTO {
  profile_public: boolean;
  allow_friend_requests: boolean;
  show_online_status: boolean;
  default_public_replays: boolean;
}

export interface PlayerProfileDTO {
  id: number;
  username: string;
  display_name: string;
  email?: string | null;
  is_guest: boolean;
  avatar_color: string;
  elo_rating: number;
  peak_rating: number;
  clash_rp?: number;
  current_streak?: number;
  best_win_streak?: number;
  rated_games_played?: number;
  demotion_shield_games?: number;
  recent_form?: Array<'W' | 'L' | 'D'>;
  division?: DivisionDTO;
  wins: number;
  losses: number;
  draws: number;
  total_matches?: number;
  win_rate?: number;
  is_staff?: boolean;
  is_superuser?: boolean;
  is_suspended?: boolean;
  privacy?: PlayerPrivacyDTO;
}

export interface LeaderboardEntryDTO extends PlayerProfileDTO {
  rank: number;
  rank_delta?: number;
  period_delta?: number;
  period_rp?: number;
  period_games?: number;
  puzzle_rating?: number;
  puzzles_solved?: number;
}

export interface LeaderboardMeDTO extends LeaderboardEntryDTO {
  placement_remaining: number;
  next_division: string | null;
  pts_to_next: number;
  progress_pct: number;
}

export interface AchievementDTO {
  code: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  unlocked: boolean;
  unlocked_at: string | null;
}

export interface RatingHistoryPointDTO {
  match_id: string;
  rating_before: number;
  rating_after: number;
  delta: number;
  created_at: string;
}

export interface ModeStatDTO {
  total: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
}

export interface PuzzleStatsDTO {
  puzzle_rating: number;
  solved_count: number;
  daily_streak: number;
  best_streak: number;
}

export interface PublicProfileDTO {
  profile: PlayerProfileDTO;
  is_private?: boolean;
  member_since: string;
  rating_history: RatingHistoryPointDTO[];
  mode_stats: Record<'ranked' | 'quick' | 'friend', ModeStatDTO>;
  achievements: AchievementDTO[];
  puzzle_stats: PuzzleStatsDTO;
  recent_matches: Array<MatchHistoryItemDTO & { is_public_replay?: boolean; can_view_replay?: boolean }>;
}

export interface ReplayBundleDTO {
  id: string;
  mode: 'quick' | 'ranked' | 'friend' | 'four_player' | 'tournament';
  player_count?: number;
  status: string;
  board_size: 7 | 9 | 11;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  is_public_replay: boolean;
  can_toggle_privacy: boolean;
  players: PlayerProfileDTO[];
  winner_seat: number | null;
  win_reason: string | null;
  initial_state: GameState;
  moves: Array<{
    ply: number;
    playerId: number;
    action: MoveAction;
    notation: string;
    timestamp: number;
  }>;
  total_plies: number;
  created_at: string;
  finished_at: string | null;
}

export interface PuzzleDTO {
  slug: string;
  title: string;
  description: string;
  difficulty: 'beginner' | 'casual' | 'intermediate' | 'advanced' | 'expert';
  category: 'best_move' | 'wall_tactics' | 'multi_move';
  rating: number;
  initial_state: GameState;
  total_steps: number;
  hint: string;
  explanation: string;
  is_daily: boolean;
  solved: boolean;
  attempts_count: number;
  completed_at: string | null;
}

export interface PuzzleAttemptResultDTO {
  correct: boolean;
  solved: boolean;
  next_step_index?: number;
  opponent_reply?: MoveAction | null;
  state?: GameState;
  message?: string;
  hint?: string;
  explanation?: string | null;
  stats: PuzzleStatsDTO;
}

export type RoomMemberStatus = 'JOINED' | 'READY' | 'TEMPORARILY_DISCONNECTED' | 'LEFT';

export type RoomState = 'WAITING' | 'READY' | 'STARTING' | 'STARTED' | 'CANCELLED' | 'EXPIRED';

export interface RoomParticipantDTO {
  seat: number;
  is_ready: boolean;
  member_status?: RoomMemberStatus;
  is_host?: boolean;
  last_heartbeat_at?: string;
  profile: PlayerProfileDTO;
}

export interface RoomDTO {
  id: string;
  code: string;
  mode: 'quick' | 'ranked' | 'friend' | 'four_player' | 'tournament';
  player_count: number;
  status: 'waiting' | 'ready' | 'starting' | 'started' | 'cancelled' | 'expired' | 'active' | 'finished';
  room_state?: RoomState;
  room_version?: number;
  board_size: 7 | 9 | 11;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  is_public: boolean;
  host_id?: number;
  host_username: string;
  host_display_name?: string;
  previous_host_name?: string | null;
  host_migrated_at?: string | null;
  start_countdown_until?: string | null;
  occupied_seats?: number;
  ready_count?: number;
  participants: RoomParticipantDTO[];
  active_match_id: string | null;
  viewer_joined: boolean;
  viewer_is_host?: boolean;
  created_at: string;
}

export interface RematchStateDTO {
  id: string | null;
  status: 'none' | 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  requested_by_seat: number | null;
  accepted_seats: number[];
  required_seats: number[];
  declined_by_seat: number | null;
  expires_at: string | null;
  timeout_sec: number;
  resulting_match_id: string | null;
  can_request: boolean;
  opponent_disconnected: boolean;
}

export interface TournamentContextDTO {
  tournament_id: string;
  tournament_title: string;
  round_number: number;
  format: 'single_elimination' | 'round_robin';
  tournament_status: 'registration' | 'active' | 'finished';
  viewer_outcome: 'champion' | 'advanced' | 'eliminated' | 'won_round' | 'lost_round' | 'completed' | null;
  champion_name: string | null;
}

export interface RatingBreakdownDTO {
  mode?: string;
  mode_weight?: number;
  k_factor?: number;
  is_placement?: boolean;
  placement_game?: number | null;
  base_delta?: number;
  upset_bonus?: number;
  streak_bonus?: number;
  dominant_bonus?: number;
  daily_bonus?: number;
  shield_saved?: boolean;
  shield_remaining?: number;
  promoted?: boolean;
  bot_capped?: boolean;
  rp_delta?: number;
  note?: string;
}

export interface RatingChangeDTO {
  rating_before: number;
  rating_after: number;
  delta: number;
  rp_delta?: number;
  mode?: string;
  breakdown?: RatingBreakdownDTO;
}

export interface UnlockedAchievementDTO {
  code: string;
  title: string;
  description: string;
  icon: string;
}

export interface MatchReactionDTO {
  seq: number;
  seat: number;
  sender_name: string;
  emoji: string;
  label?: string;
  ts: number;
}

export interface HeadToHeadDTO {
  p1_wins: number;
  p2_wins: number;
  draws: number;
  total: number;
}

export interface FriendEntryDTO {
  friendship_id: number;
  status: string;
  is_online: boolean;
  player: PlayerProfileDTO;
  created_at: string;
}

export interface DirectChallengeDTO {
  id: string;
  status: string;
  board_size: number;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  match_id: string | null;
  challenger: PlayerProfileDTO;
  challenged: PlayerProfileDTO;
  expires_at: string;
  created_at: string;
}

export interface FriendsOverviewDTO {
  friends: FriendEntryDTO[];
  incoming_requests: FriendEntryDTO[];
  outgoing_requests: FriendEntryDTO[];
  incoming_challenges: DirectChallengeDTO[];
  outgoing_challenges: DirectChallengeDTO[];
}

export interface OnlineMatchDTO {
  id: string;
  room_code: string | null;
  mode: 'quick' | 'ranked' | 'friend' | 'four_player' | 'tournament';
  player_count?: number;
  status: 'playing' | 'finished' | 'abandoned' | 'cancelled';
  board_size: 7 | 9 | 11;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  state_version: number;
  state: GameState;
  clocks_ms: number[];
  players: PlayerProfileDTO[];
  viewer_seat: number | null;
  is_spectator: boolean;
  draw_offered_by_seat: number | null;
  rematch_requested_by_seat: number | null;
  rematch_match_id: string | null;
  rematch?: RematchStateDTO;
  winner_seat: number | null;
  win_reason: string | null;
  is_public_replay?: boolean;
  spectator_count?: number;
  state_checksum?: string;
  barricades_used?: number[];
  rating_changes?: Record<string, RatingChangeDTO> | null;
  unlocked_achievements?: UnlockedAchievementDTO[];
  tournament_context?: TournamentContextDTO | null;
  head_to_head?: HeadToHeadDTO | null;
  reactions?: MatchReactionDTO[];
  created_at: string;
  finished_at?: string | null;
  duration_sec?: number | null;
}

export interface LiveMatchSummaryDTO {
  id: string;
  mode: string;
  status?: string;
  player_count?: number;
  board_size: number;
  time_control_sec?: number;
  increment_sec?: number;
  ply: number;
  spectator_count?: number;
  players: PlayerProfileDTO[];
  created_at?: string;
  updated_at: string;
}

export interface MatchHistoryItemDTO {
  id: string;
  mode: string;
  player_count?: number;
  status: string;
  board_size: number;
  ply: number;
  win_reason: string | null;
  winner_id: number | null;
  is_public_replay?: boolean;
  players: PlayerProfileDTO[];
  created_at: string;
}

export interface LobbyStatsDTO {
  online_players: number;
  players_in_game: number;
  active_matches_count: number;
  waiting_rooms_count?: number;
  players_searching: number;
  spectators_count?: number;
  open_rooms_total?: number;
  live_matches_total?: number;
  open_rooms: RoomDTO[];
  live_matches: LiveMatchSummaryDTO[];
}

export interface ActiveSessionDTO {
  active_match: OnlineMatchDTO | null;
  active_match_id?: string | null;
  active_match_mode?: string | null;
  active_room: RoomDTO | null;
  active_ticket?: MatchmakingTicketDTO | null;
}

export interface HealthStatusDTO {
  status: string;
  service: string;
  database: string;
}

export interface MatchmakingTicketDTO {
  id: string;
  mode: 'quick' | 'ranked' | 'four_player';
  player_count?: number;
  time_control_sec: number;
  increment_sec: number;
  status: 'searching' | 'matched' | 'cancelled';
  match_id: string | null;
  match?: OnlineMatchDTO;
  created_at: string;
}

export interface TournamentSummaryDTO {
  id: string;
  title: string;
  description: string;
  format: 'single_elimination' | 'round_robin';
  visibility: 'public' | 'private';
  invite_code: string | null;
  season_label: string;
  max_participants: number;
  participants_count: number;
  board_size: number;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  status: 'registration' | 'active' | 'finished';
  current_round: number;
  host: PlayerProfileDTO;
  winner: PlayerProfileDTO | null;
  is_joined: boolean;
  is_host: boolean;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface TournamentParticipantDTO {
  seed: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  eliminated: boolean;
  profile: PlayerProfileDTO;
}

export interface TournamentMatchDTO {
  id: string;
  round_number: number;
  bracket_slot: number;
  status: 'pending' | 'active' | 'bye' | 'finished';
  game_match_id: string | null;
  player1: PlayerProfileDTO | null;
  player2: PlayerProfileDTO | null;
  winner: PlayerProfileDTO | null;
}

export interface TournamentDetailDTO extends TournamentSummaryDTO {
  participants: TournamentParticipantDTO[];
  matches: TournamentMatchDTO[];
}

export interface PublicStatusDTO {
  maintenance_mode: boolean;
  maintenance_message: string;
  announcements: Array<{ id: number; title: string; body: string; severity: 'info' | 'event' | 'warning'; created_at: string }>;
  active_season: { code: string; name: string } | null;
  enabled_themes: string[];
}

function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.location?.hostname) {
    return `http://${window.location.hostname}:8000/api`;
  }
  return '/api';
}

const API_BASE = resolveApiBase();

export class APIError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Token ${options.token}`;
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      debugLog('api', 'timeout', { method: options.method ?? 'GET', path, timeoutMs });
      throw new APIError('Request timed out. Please check your connection and try again.', 408);
    }
    throw err;
  } finally {
    if (timeoutId !== null) globalThis.clearTimeout(timeoutId);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (typeof data === 'object' && data && ('error' in data || 'detail' in data)
        ? String((data as { error?: string; detail?: string }).error || (data as { detail?: string }).detail)
        : null) || `Request failed (${res.status})`;
    debugLog('api', 'error', { method: options.method ?? 'GET', path, status: res.status, msg });
    throw new APIError(msg, res.status, data);
  }
  return data as T;
}

export const api = {
  // System health
  health: () => request<HealthStatusDTO>('/health/'),

  // Auth
  register: (username: string, password: string, display_name?: string) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/register/', {
      method: 'POST',
      body: { username, password, display_name: display_name || username },
    }),

  registerWithEmail: (
    payload: {
      display_name: string;
      email: string;
      password: string;
      avatar_color?: string;
      upgrade_guest?: boolean;
    },
    token?: string | null
  ) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/register/', {
      method: 'POST',
      token,
      body: payload,
    }),

  login: (identifier: string, password: string) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/login/', {
      method: 'POST',
      body: identifier.includes('@')
        ? { email: identifier, password }
        : { username: identifier, password },
    }),

  createGuest: (display_name?: string) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/guest/', {
      method: 'POST',
      body: { display_name: display_name || '' },
    }),

  logout: (token: string) =>
    request<{ status: string }>('/auth/logout/', { method: 'POST', token }),

  me: (token: string) =>
    request<{ profile: PlayerProfileDTO }>('/auth/me/', { token }),

  updateMe: (token: string, patch: { display_name?: string; avatar_color?: string }) =>
    request<{ profile: PlayerProfileDTO }>('/auth/me/', {
      method: 'PATCH',
      token,
      body: patch,
    }),

  publicStatus: () => request<PublicStatusDTO>('/auth/public-status/'),

  changePassword: (token: string, current_password: string, new_password: string) =>
    request<{ status: string; token: string }>('/auth/change-password/', {
      method: 'POST',
      token,
      body: { current_password, new_password },
    }),

  requestPasswordReset: (username: string) =>
    request<{ status: string; message: string; debug_reset_token?: string }>('/auth/password-reset/request/', {
      method: 'POST',
      body: { username },
    }),

  confirmPasswordReset: (tokenStr: string, new_password: string) =>
    request<{ status: string }>('/auth/password-reset/confirm/', {
      method: 'POST',
      body: { token: tokenStr, new_password },
    }),

  deleteAccount: (token: string, payload: { password?: string; confirm?: boolean }) =>
    request<{ status: string }>('/auth/account/', { method: 'DELETE', token, body: payload }),

  getPrivacy: (token: string) => request<{ privacy: PlayerPrivacyDTO }>('/auth/privacy/', { token }),

  updatePrivacy: (token: string, patch: Partial<PlayerPrivacyDTO>) =>
    request<{ privacy: PlayerPrivacyDTO }>('/auth/privacy/', { method: 'PATCH', token, body: patch }),

  listBlocks: (token: string) =>
    request<{ blocked_players: Array<{ username: string; display_name: string; created_at: string }> }>('/auth/blocks/', { token }),

  blockPlayer: (token: string, username: string) =>
    request<{ blocked: string }>('/auth/blocks/', { method: 'POST', token, body: { username } }),

  unblockPlayer: (token: string, username: string) =>
    request<{ unblocked: string }>(`/auth/blocks/${encodeURIComponent(username)}/`, { method: 'DELETE', token }),

  reportPlayer: (token: string, payload: { username: string; category: string; details: string; match_id?: string | null }) =>
    request<{ report_id: number; status: string }>('/auth/reports/', { method: 'POST', token, body: payload }),

  // Friends & 1-Tap Direct Challenges
  listFriends: (token: string) =>
    request<FriendsOverviewDTO>('/auth/friends/', { token }),

  sendFriendRequest: (username: string, token: string) =>
    request<{ status: string; friendship_id?: number }>('/auth/friends/request/', {
      method: 'POST',
      token,
      body: { username },
    }),

  respondFriendRequest: (friendshipId: number, action: 'accept' | 'decline' | 'remove', token: string) =>
    request<{ status: string }>(`/auth/friends/${friendshipId}/respond/`, {
      method: 'POST',
      token,
      body: { action },
    }),

  sendDirectChallenge: (
    payload: {
      username: string;
      time_control_sec?: number;
      increment_sec?: number;
      board_size?: 7 | 9 | 11;
      walls_per_player?: number;
    },
    token: string
  ) =>
    request<{ challenge: DirectChallengeDTO }>('/auth/challenges/', {
      method: 'POST',
      token,
      body: payload,
    }),

  respondDirectChallenge: (challengeId: string, action: 'accept' | 'decline' | 'cancel', token: string) =>
    request<{ status: string; challenge: DirectChallengeDTO; match?: OnlineMatchDTO }>(
      `/auth/challenges/${challengeId}/respond/`,
      { method: 'POST', token, body: { action } }
    ),

  leaderboard: (
    period: 'global' | 'seasonal' | 'weekly' | 'monthly' = 'global',
    q = '',
    mode: 'all' | 'ranked' | 'bot_gauntlet' | 'puzzles' = 'all',
    token?: string | null
  ) => {
    const params = new URLSearchParams({ period, mode });
    if (q.trim()) params.set('q', q.trim());
    return request<{
      period: string;
      mode?: string;
      season?: { code: string; name: string } | null;
      players: LeaderboardEntryDTO[];
      me?: LeaderboardMeDTO | null;
    }>(`/auth/leaderboard/?${params.toString()}`, { token });
  },

  submitBotMatchResult: (
    payload: {
      match_client_id: string;
      difficulty: string;
      personality?: string;
      result: 'win' | 'loss' | 'draw';
      ply: number;
      walls_remaining: number;
      board_size?: number;
    },
    token: string
  ) =>
    request<{
      duplicate?: boolean;
      opponent_rating?: number;
      rating_change: RatingChangeDTO;
      profile: PlayerProfileDTO;
    }>('/games/bot-match-result/', { method: 'POST', token, body: payload }),

  playerProfile: (username: string, opts?: { mode?: string; result?: string; token?: string | null }) => {
    const params = new URLSearchParams();
    if (opts?.mode) params.set('mode', opts.mode);
    if (opts?.result) params.set('result', opts.result);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<PublicProfileDTO>(`/auth/players/${encodeURIComponent(username)}/${qs}`, {
      token: opts?.token,
    });
  },

  // Lobby & Rooms
  lobbyStats: (
    token?: string | null,
    opts?: { q?: string; mode?: string; limit?: number; offset?: number; signal?: AbortSignal }
  ) => {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set('q', opts.q.trim());
    if (opts?.mode && opts.mode !== 'all') params.set('mode', opts.mode);
    if (opts?.limit) params.set('limit', String(opts.limit));
    if (opts?.offset) params.set('offset', String(opts.offset));
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<LobbyStatsDTO>(`/games/lobby/${qs}`, { token, signal: opts?.signal });
  },

  activeSession: (token: string) =>
    request<ActiveSessionDTO>('/games/active-session/', { token }),

  createRoom: (
    token: string,
    payload: {
      mode?: 'friend' | 'quick' | 'ranked' | 'four_player';
      player_count?: 2 | 4;
      board_size?: 7 | 9 | 11;
      walls_per_player?: number;
      time_control_sec?: number;
      increment_sec?: number;
      is_public?: boolean;
    }
  ) =>
    request<{ room: RoomDTO }>('/games/rooms/', { method: 'POST', token, body: payload }),

  getRoom: (code: string, token?: string | null) =>
    request<{ room: RoomDTO }>(`/games/rooms/${encodeURIComponent(code)}/`, { token }),

  joinRoom: (code: string, token: string) =>
    request<{ room: RoomDTO; match?: OnlineMatchDTO }>(`/games/rooms/${encodeURIComponent(code)}/join/`, {
      method: 'POST',
      token,
      body: {},
    }),

  leaveRoom: (code: string, token: string) =>
    request<{ room: RoomDTO | null; left: boolean; room_closed: boolean; host_migrated_to: string | null }>(
      `/games/rooms/${encodeURIComponent(code)}/leave/`,
      { method: 'POST', token, body: {} }
    ),

  heartbeatRoom: (code: string, token: string) =>
    request<{ room: RoomDTO; match?: OnlineMatchDTO }>(
      `/games/rooms/${encodeURIComponent(code)}/heartbeat/`,
      { method: 'POST', token, body: {} }
    ),

  startRoom: (code: string, token: string) =>
    request<{ room: RoomDTO; match?: OnlineMatchDTO }>(
      `/games/rooms/${encodeURIComponent(code)}/start/`,
      { method: 'POST', token, body: {} }
    ),

  setRoomReady: (code: string, is_ready: boolean, token: string) =>
    request<{ room: RoomDTO; match?: OnlineMatchDTO }>(
      `/games/rooms/${encodeURIComponent(code)}/ready/`,
      { method: 'POST', token, body: { is_ready } }
    ),

  // Matchmaking
  joinQueue: (
    token: string,
    payload: { mode: 'quick' | 'ranked' | 'four_player'; time_control_sec: number; increment_sec: number }
  ) =>
    request<{ ticket: MatchmakingTicketDTO }>('/matchmaking/queue/', {
      method: 'POST',
      token,
      body: payload,
    }),

  pollQueue: (ticketId: string, token: string) =>
    request<{ ticket: MatchmakingTicketDTO }>(`/matchmaking/queue/${ticketId}/`, { token }),

  cancelQueue: (ticketId: string, token: string) =>
    request<{ cancelled: boolean }>(`/matchmaking/queue/${ticketId}/cancel/`, {
      method: 'POST',
      token,
      body: {},
    }),

  // Matches & Replay Studio
  getMatchState: (
    matchId: string,
    sinceVersion?: number,
    token?: string | null,
    sinceReactionSeq?: number
  ) => {
    const params = new URLSearchParams();
    if (sinceVersion !== undefined) params.set('since_version', String(sinceVersion));
    if (sinceReactionSeq !== undefined && sinceReactionSeq > 0) {
      params.set('since_reaction_seq', String(sinceReactionSeq));
    }
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<
      | { unchanged: true; state_version: number; clocks_ms: number[]; reactions?: MatchReactionDTO[] }
      | { unchanged: false; match: OnlineMatchDTO }
    >(`/games/matches/${matchId}/state/${qs}`, { token });
  },

  sendMatchReaction: (matchId: string, emoji: string, label: string, token: string) =>
    request<{ reaction: MatchReactionDTO }>(`/games/matches/${matchId}/react/`, {
      method: 'POST',
      token,
      body: { emoji, label },
    }),

  submitMove: (
    matchId: string,
    action: MoveAction,
    expectedVersion: number,
    token: string,
    clientActionId?: string
  ) =>
    request<{ match: OnlineMatchDTO }>(`/games/matches/${matchId}/move/`, {
      method: 'POST',
      token,
      body: {
        action,
        expected_version: expectedVersion,
        ...(clientActionId ? { client_action_id: clientActionId } : {}),
      },
    }),

  resignMatch: (matchId: string, token: string) =>
    request<{ match: OnlineMatchDTO }>(`/games/matches/${matchId}/resign/`, {
      method: 'POST',
      token,
      body: {},
    }),

  respondDraw: (matchId: string, decision: 'offer' | 'accept' | 'decline', token: string) =>
    request<{ match: OnlineMatchDTO }>(`/games/matches/${matchId}/draw/`, {
      method: 'POST',
      token,
      body: { decision },
    }),

  requestRematch: (
    matchId: string,
    token: string,
    action: 'request' | 'accept' | 'decline' | 'cancel' = 'request'
  ) =>
    request<{ match: OnlineMatchDTO; rematch_created?: boolean; message?: string }>(
      `/games/matches/${matchId}/rematch/`,
      {
        method: 'POST',
        token,
        body: { action },
      }
    ),

  matchHistory: (token: string) =>
    request<{ matches: MatchHistoryItemDTO[] }>('/games/matches/history/', { token }),

  getReplay: (matchId: string, token?: string | null) =>
    request<{ replay: ReplayBundleDTO }>(`/games/matches/${matchId}/replay/`, { token }),

  setReplayPrivacy: (matchId: string, is_public_replay: boolean, token: string) =>
    request<{ id: string; is_public_replay: boolean }>(
      `/games/matches/${matchId}/replay-privacy/`,
      { method: 'POST', token, body: { is_public_replay } }
    ),

  // Tactical Puzzles
  listPuzzles: (opts?: { difficulty?: string; category?: string; token?: string | null }) => {
    const params = new URLSearchParams();
    if (opts?.difficulty) params.set('difficulty', opts.difficulty);
    if (opts?.category) params.set('category', opts.category);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ puzzles: PuzzleDTO[]; daily_slug: string; stats: PuzzleStatsDTO }>(
      `/puzzles/${qs}`,
      { token: opts?.token }
    );
  },

  dailyPuzzle: (token?: string | null) =>
    request<{ puzzle: PuzzleDTO; stats: PuzzleStatsDTO }>('/puzzles/daily/', { token }),

  getPuzzle: (slug: string, token?: string | null) =>
    request<{ puzzle: PuzzleDTO; stats: PuzzleStatsDTO }>(`/puzzles/${encodeURIComponent(slug)}/`, {
      token,
    }),

  attemptPuzzle: (
    slug: string,
    payload: { action: MoveAction; step_index: number; used_hint?: boolean },
    token: string
  ) =>
    request<PuzzleAttemptResultDTO>(`/puzzles/${encodeURIComponent(slug)}/attempt/`, {
      method: 'POST',
      token,
      body: payload,
    }),

  // Free-Entry Tournaments
  listTournaments: (opts?: { status?: string; season?: string; token?: string | null }) => {
    const params = new URLSearchParams();
    if (opts?.status) params.set('status', opts.status);
    if (opts?.season) params.set('season', opts.season);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return request<{ tournaments: TournamentSummaryDTO[]; seasons: string[] }>(
      `/tournaments/${qs}`,
      { token: opts?.token }
    );
  },

  createTournament: (
    token: string,
    payload: {
      title: string;
      description?: string;
      format: 'single_elimination' | 'round_robin';
      visibility: 'public' | 'private';
      season_label?: string;
      max_participants: number;
      time_control_sec: number;
      increment_sec: number;
      walls_per_player?: number;
    }
  ) =>
    request<{ tournament: TournamentDetailDTO }>('/tournaments/create/', {
      method: 'POST',
      token,
      body: payload,
    }),

  getTournament: (tournamentId: string, token?: string | null, inviteCode?: string) => {
    const qs = inviteCode ? `?invite_code=${encodeURIComponent(inviteCode)}` : '';
    return request<{ tournament: TournamentDetailDTO }>(`/tournaments/${tournamentId}/${qs}`, {
      token,
    });
  },

  joinTournament: (tournamentId: string, token: string, invite_code = '') =>
    request<{ tournament: TournamentDetailDTO }>(`/tournaments/${tournamentId}/join/`, {
      method: 'POST',
      token,
      body: { invite_code },
    }),

  joinTournamentByCode: (invite_code: string, token: string) =>
    request<{ tournament: TournamentDetailDTO }>('/tournaments/join-code/', {
      method: 'POST',
      token,
      body: { invite_code },
    }),

  startTournament: (tournamentId: string, token: string) =>
    request<{ tournament: TournamentDetailDTO }>(`/tournaments/${tournamentId}/start/`, {
      method: 'POST',
      token,
      body: {},
    }),

  // Super Admin API (requires server-verified is_staff / is_superuser)
  adminOverview: (token: string) => request<any>('/admin/overview/', { token }),
  adminUsers: (token: string, opts?: { q?: string; type?: string }) => {
    const p = new URLSearchParams();
    if (opts?.q) p.set('q', opts.q);
    if (opts?.type) p.set('type', opts.type);
    const qs = p.toString() ? `?${p.toString()}` : '';
    return request<{ users: any[] }>(`/admin/users/${qs}`, { token });
  },
  adminModerateUser: (token: string, userId: number, payload: Record<string, unknown>) =>
    request<any>(`/admin/users/${userId}/moderate/`, { method: 'POST', token, body: payload }),
  adminMatchesAndRooms: (token: string) =>
    request<{ rooms: any[]; matches: any[]; queues: any[] }>('/admin/matches/', { token }),
  adminTerminateMatch: (token: string, matchId: string) =>
    request<any>(`/admin/matches/${matchId}/terminate/`, { method: 'POST', token, body: {} }),
  adminReports: (token: string, statusFilter = '') =>
    request<{ reports: any[] }>(`/admin/reports/${statusFilter ? `?status=${statusFilter}` : ''}`, { token }),
  adminResolveReport: (token: string, reportId: number, payload: { status: string; resolution_note: string; suspend_player?: boolean }) =>
    request<any>(`/admin/reports/${reportId}/resolve/`, { method: 'POST', token, body: payload }),
  adminAnnouncements: (token: string) => request<{ announcements: any[] }>('/admin/announcements/', { token }),
  adminCreateAnnouncement: (token: string, payload: { title: string; body: string; severity: string }) =>
    request<any>('/admin/announcements/', { method: 'POST', token, body: payload }),
  adminToggleAnnouncement: (token: string, annId: number, is_active: boolean) =>
    request<any>(`/admin/announcements/${annId}/`, { method: 'PATCH', token, body: { is_active } }),
  adminDeleteAnnouncement: (token: string, annId: number) =>
    request<any>(`/admin/announcements/${annId}/`, { method: 'DELETE', token }),
  adminUpdateConfig: (token: string, patch: Record<string, unknown>) =>
    request<any>('/admin/config/', { method: 'PATCH', token, body: patch }),
  adminSeasons: (token: string) => request<{ seasons: any[]; achievements: any[] }>('/admin/seasons/', { token }),
  adminCreateSeason: (token: string, payload: { code: string; name: string; description?: string; is_active?: boolean }) =>
    request<any>('/admin/seasons/', { method: 'POST', token, body: payload }),
  adminPuzzles: (token: string) => request<{ puzzles: any[] }>('/admin/puzzles/', { token }),
  adminCreatePuzzle: (token: string, payload: Record<string, unknown>) =>
    request<any>('/admin/puzzles/', { method: 'POST', token, body: payload }),
  adminTournaments: (token: string) => request<{ tournaments: any[] }>('/admin/tournaments/', { token }),
  adminCloseTournament: (token: string, tournamentId: string) =>
    request<any>(`/admin/tournaments/${tournamentId}/close/`, { method: 'POST', token, body: {} }),
  adminAuditLogs: (token: string) => request<{ logs: any[] }>('/admin/audit-logs/', { token }),
};
