import type { GameState, MoveAction } from '../game-engine/types';

export interface DivisionDTO {
  id: string;
  label: string;
  color: string;
}

export interface PlayerProfileDTO {
  id: number;
  username: string;
  display_name: string;
  is_guest: boolean;
  avatar_color: string;
  elo_rating: number;
  peak_rating: number;
  division?: DivisionDTO;
  wins: number;
  losses: number;
  draws: number;
  total_matches?: number;
  win_rate?: number;
}

export interface LeaderboardEntryDTO extends PlayerProfileDTO {
  rank: number;
  period_delta?: number;
  period_games?: number;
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

export interface RoomParticipantDTO {
  seat: number;
  is_ready: boolean;
  profile: PlayerProfileDTO;
}

export interface RoomDTO {
  id: string;
  code: string;
  mode: 'quick' | 'ranked' | 'friend' | 'four_player' | 'tournament';
  player_count: number;
  status: 'waiting' | 'active' | 'finished';
  board_size: 7 | 9 | 11;
  walls_per_player: number;
  time_control_sec: number;
  increment_sec: number;
  is_public: boolean;
  host_username: string;
  participants: RoomParticipantDTO[];
  active_match_id: string | null;
  viewer_joined: boolean;
  created_at: string;
}

export interface OnlineMatchDTO {
  id: string;
  room_code: string | null;
  mode: 'quick' | 'ranked' | 'friend' | 'four_player' | 'tournament';
  player_count?: number;
  status: 'playing' | 'finished';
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
  winner_seat: number | null;
  win_reason: string | null;
  is_public_replay?: boolean;
  created_at: string;
}

export interface LiveMatchSummaryDTO {
  id: string;
  mode: string;
  player_count?: number;
  board_size: number;
  ply: number;
  players: PlayerProfileDTO[];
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
  active_matches_count: number;
  open_rooms: RoomDTO[];
  live_matches: LiveMatchSummaryDTO[];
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

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/$/, '');

export class APIError extends Error {
  status: number;
  data: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Token ${options.token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (typeof data === 'object' && data && ('error' in data || 'detail' in data)
        ? String((data as { error?: string; detail?: string }).error || (data as { detail?: string }).detail)
        : null) || `Request failed (${res.status})`;
    throw new APIError(msg, res.status, data);
  }
  return data as T;
}

export const api = {
  // Auth
  register: (username: string, password: string, display_name?: string) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/register/', {
      method: 'POST',
      body: { username, password, display_name: display_name || username },
    }),

  login: (username: string, password: string) =>
    request<{ token: string; profile: PlayerProfileDTO }>('/auth/login/', {
      method: 'POST',
      body: { username, password },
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

  leaderboard: (period: 'global' | 'weekly' | 'monthly' = 'global', q = '') => {
    const params = new URLSearchParams({ period });
    if (q.trim()) params.set('q', q.trim());
    return request<{ period: string; players: LeaderboardEntryDTO[] }>(`/auth/leaderboard/?${params.toString()}`);
  },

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
  lobbyStats: (token?: string | null) =>
    request<LobbyStatsDTO>('/games/lobby/', { token }),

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
    request<{ room: RoomDTO }>(`/games/rooms/${encodeURIComponent(code)}/join/`, {
      method: 'POST',
      token,
      body: {},
    }),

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
  getMatchState: (matchId: string, sinceVersion?: number, token?: string | null) => {
    const qs = sinceVersion !== undefined ? `?since_version=${sinceVersion}` : '';
    return request<
      | { unchanged: true; state_version: number; clocks_ms: number[] }
      | { unchanged: false; match: OnlineMatchDTO }
    >(`/games/matches/${matchId}/state/${qs}`, { token });
  },

  submitMove: (matchId: string, action: MoveAction, expectedVersion: number, token: string) =>
    request<{ match: OnlineMatchDTO }>(`/games/matches/${matchId}/move/`, {
      method: 'POST',
      token,
      body: { action, expected_version: expectedVersion },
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

  requestRematch: (matchId: string, token: string) =>
    request<{ match: OnlineMatchDTO }>(`/games/matches/${matchId}/rematch/`, {
      method: 'POST',
      token,
      body: {},
    }),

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
};
