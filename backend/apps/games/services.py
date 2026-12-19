"""Server-authoritative match lifecycle, clock calculation, Elo & 4-player processing."""

from __future__ import annotations

from datetime import datetime, timedelta
import random
import time
from typing import Any, Callable, Dict, List, Optional, Tuple, TypeVar

from django.db import IntegrityError, OperationalError, connection, transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.achievements import evaluate_match_achievements
from apps.accounts.models import PlayerAchievement, PlayerProfile, RatingHistory
from apps.accounts.views import get_or_create_profile, serialize_profile
from .engine import GameState, PlayerState, Position, Wall, apply_move, eliminate_player
from .models import GameMatch, GameMove, GameRoom, MatchRematchRequest

T = TypeVar("T")

PLAYER_COLORS = ["#8B5CF6", "#22D3EE", "#F59E0B", "#EC4899"]
REMATCH_TIMEOUT_SEC = 60
OPPONENT_OFFLINE_GRACE_SEC = 120


def run_with_sqlite_retry(fn: Callable[[], T], max_attempts: int = 8) -> T:
    """Retries short SQLite lock contentions across separate OS worker processes."""
    for attempt in range(max_attempts):
        try:
            return fn()
        except OperationalError as exc:
            msg = str(exc).lower()
            if ("locked" in msg or "busy" in msg) and attempt < max_attempts - 1:
                time.sleep(0.025 * (attempt + 1) + random.uniform(0.005, 0.02))
                continue
            raise
    return fn()


def acquire_sqlite_write_lock() -> None:
    """Upgrades the current transaction to IMMEDIATE on SQLite for cross-process serialization."""
    if connection.vendor == "sqlite":
        with connection.cursor() as cursor:
            cursor.execute("UPDATE games_gamematch SET state_version = state_version WHERE 0 = 1")


def initial_state_dict(
    board_size: int,
    walls_per_player: int,
    p1_name: str,
    p2_name: str,
    p3_name: Optional[str] = None,
    p4_name: Optional[str] = None,
) -> Dict[str, Any]:
    mid = board_size // 2
    players: List[Dict[str, Any]] = [
        {
            "id": 0,
            "name": p1_name,
            "position": {"row": board_size - 1, "col": mid},
            "goalEdge": "TOP",
            "wallsRemaining": walls_per_player,
            "color": PLAYER_COLORS[0],
            "eliminated": False,
        },
        {
            "id": 1,
            "name": p2_name,
            "position": {"row": 0, "col": mid},
            "goalEdge": "BOTTOM",
            "wallsRemaining": walls_per_player,
            "color": PLAYER_COLORS[1],
            "eliminated": False,
        },
    ]
    if p3_name is not None and p4_name is not None:
        players.extend(
            [
                {
                    "id": 2,
                    "name": p3_name,
                    "position": {"row": mid, "col": 0},
                    "goalEdge": "RIGHT",
                    "wallsRemaining": walls_per_player,
                    "color": PLAYER_COLORS[2],
                    "eliminated": False,
                },
                {
                    "id": 3,
                    "name": p4_name,
                    "position": {"row": mid, "col": board_size - 1},
                    "goalEdge": "LEFT",
                    "wallsRemaining": walls_per_player,
                    "color": PLAYER_COLORS[3],
                    "eliminated": False,
                },
            ]
        )

    return {
        "boardSize": board_size,
        "players": players,
        "walls": [],
        "currentPlayerIndex": 0,
        "status": "playing",
        "winnerId": None,
        "winReason": None,
        "ply": 0,
    }


def dict_to_engine_state(data: Dict[str, Any]) -> GameState:
    players = tuple(
        PlayerState(
            id=p["id"],
            position=Position(p["position"]["row"], p["position"]["col"]),
            goal_edge=p["goalEdge"],
            walls_remaining=p["wallsRemaining"],
            name=p.get("name", f"Player {p['id'] + 1}"),
            eliminated=bool(p.get("eliminated", False)),
        )
        for p in data["players"]
    )
    walls = tuple(
        Wall(w["row"], w["col"], w["orientation"], placed_by=w.get("placedBy"))
        for w in data.get("walls", [])
    )
    return GameState(
        board_size=data["boardSize"],
        players=players,
        walls=walls,
        current_player_index=data["currentPlayerIndex"],
        status=data["status"],
        winner_id=data.get("winnerId"),
        win_reason=data.get("winReason"),
        ply=data.get("ply", 0),
    )


def engine_state_to_dict(state: GameState, prev_players: list[dict]) -> Dict[str, Any]:
    return {
        "boardSize": state.board_size,
        "players": [
            {
                "id": p.id,
                "name": p.name,
                "position": {"row": p.position.row, "col": p.position.col},
                "goalEdge": p.goal_edge,
                "wallsRemaining": p.walls_remaining,
                "color": (
                    prev_players[idx].get("color", PLAYER_COLORS[idx % len(PLAYER_COLORS)])
                    if idx < len(prev_players)
                    else PLAYER_COLORS[idx % len(PLAYER_COLORS)]
                ),
                "eliminated": p.eliminated,
            }
            for idx, p in enumerate(state.players)
        ],
        "walls": [
            {
                "row": w.row,
                "col": w.col,
                "orientation": w.orientation,
                "placedBy": w.placed_by,
            }
            for w in state.walls
        ],
        "currentPlayerIndex": state.current_player_index,
        "status": state.status,
        "winnerId": state.winner_id,
        "winReason": state.win_reason,
        "ply": state.ply,
    }


def move_notation(action: Dict[str, Any], board_size: int) -> str:
    if action["type"] == "pawn":
        pos = action["to"]
        return f"{chr(97 + pos['col'])}{board_size - pos['row']}"
    w = action["wall"]
    return f"{chr(97 + w['col'])}{board_size - 1 - w['row']}{w['orientation'].lower()}"


def create_match_from_players_list(
    players: list,
    mode: str = "quick",
    board_size: int = 9,
    walls_per_player: int = 10,
    time_control_sec: int = 300,
    increment_sec: int = 3,
    room: Optional[GameRoom] = None,
) -> GameMatch:
    if len(players) not in (2, 4):
        raise ValueError("PathClash matches require either 2 or 4 players.")
    profiles = [get_or_create_profile(u) for u in players]
    if len(players) == 4:
        state = initial_state_dict(
            board_size,
            walls_per_player,
            profiles[0].display_name,
            profiles[1].display_name,
            profiles[2].display_name,
            profiles[3].display_name,
        )
    else:
        state = initial_state_dict(
            board_size,
            walls_per_player,
            profiles[0].display_name,
            profiles[1].display_name,
        )
    initial_ms = time_control_sec * 1000
    match = GameMatch.objects.create(
        room=room,
        mode=mode,
        status="playing",
        player_count=len(players),
        board_size=board_size,
        walls_per_player=walls_per_player,
        time_control_sec=time_control_sec,
        increment_sec=increment_sec,
        player1=players[0],
        player2=players[1],
        player3=players[2] if len(players) == 4 else None,
        player4=players[3] if len(players) == 4 else None,
        current_player_index=0,
        state_json=state,
        state_version=1,
        clocks_ms=[initial_ms for _ in players],
        last_turn_started_at=None,
    )
    if room:
        room.status = "active"
        room.save(update_fields=["status", "updated_at"])
    return match


def create_match_from_players(
    player1,
    player2,
    mode: str = "quick",
    board_size: int = 9,
    walls_per_player: int = 10,
    time_control_sec: int = 300,
    increment_sec: int = 3,
    room: Optional[GameRoom] = None,
) -> GameMatch:
    return create_match_from_players_list(
        players=[player1, player2],
        mode=mode,
        board_size=board_size,
        walls_per_player=walls_per_player,
        time_control_sec=time_control_sec,
        increment_sec=increment_sec,
        room=room,
    )


def compute_live_clocks(match: GameMatch, now: Optional[datetime] = None) -> Tuple[list[int], Optional[int]]:
    """Returns (effective_clocks_ms, timed_out_player_index_or_None)."""
    default_clocks = [0] * match.player_count
    clocks = list(match.clocks_ms or default_clocks)
    if len(clocks) < match.player_count:
        clocks.extend([0] * (match.player_count - len(clocks)))
    if match.status != "playing" or match.time_control_sec <= 0 or match.last_turn_started_at is None:
        return clocks, None

    now = now or timezone.now()
    elapsed_ms = max(0, int((now - match.last_turn_started_at).total_seconds() * 1000))
    active = match.current_player_index
    remaining = max(0, clocks[active] - elapsed_ms)
    clocks[active] = remaining
    if remaining == 0:
        return clocks, active
    return clocks, None


def _notify_tournament_if_linked(match: GameMatch) -> None:
    try:
        from apps.tournaments.services import handle_tournament_match_finished

        handle_tournament_match_finished(match)
    except Exception:
        pass


def process_elo_and_stats(match: GameMatch) -> None:
    """Idempotently updates W/L/D stats, Pro-Max ELO + Clash RP across ALL modes, and tournament brackets."""
    if match.status != "finished" or match.rating_processed:
        return

    from apps.accounts.ranking import apply_promax_rating_update

    players = match.get_players()
    profiles = [PlayerProfile.objects.select_for_update().get(user=u) for u in players]
    state_players = match.state_json.get("players", [])
    ply = int(match.state_json.get("ply", 0) or 0)
    now = timezone.now()

    if match.player_count == 2:
        p1_profile, p2_profile = profiles[0], profiles[1]
        if match.winner_id == match.player1_id:
            s1, s2 = 1.0, 0.0
            p1_profile.wins += 1
            p2_profile.losses += 1
        elif match.winner_id == match.player2_id:
            s1, s2 = 0.0, 1.0
            p2_profile.wins += 1
            p1_profile.losses += 1
        else:
            s1, s2 = 0.5, 0.5
            p1_profile.draws += 1
            p2_profile.draws += 1

        r1, r2 = p1_profile.elo_rating, p2_profile.elo_rating
        w1 = int(state_players[0].get("wallsRemaining", 0)) if len(state_players) > 0 else 0
        w2 = int(state_players[1].get("wallsRemaining", 0)) if len(state_players) > 1 else 0

        # Anti-rematch-spam guard for casual modes (quick/friend): max 3 rated games vs same opponent per 24h
        casual_mode = match.mode in ("quick", "friend")
        allow_elo = True
        if casual_mode:
            day_ago = now - timedelta(hours=24)
            recent_same_pair = (
                GameMatch.objects.filter(
                    status="finished",
                    rating_processed=True,
                    mode__in=("quick", "friend"),
                    finished_at__gte=day_ago,
                )
                .filter(
                    Q(player1_id=match.player1_id, player2_id=match.player2_id)
                    | Q(player1_id=match.player2_id, player2_id=match.player1_id)
                )
                .exclude(id=match.id)
                .count()
            )
            if recent_same_pair >= 3:
                allow_elo = False

        casual_cap = 12 if casual_mode else None

        if not p1_profile.is_guest:
            apply_promax_rating_update(
                p1_profile,
                match_id=match.id,
                opponent_rating=r2 if not p2_profile.is_guest else 1200,
                score=s1,
                mode=match.mode,
                ply=ply,
                walls_remaining=w1,
                allow_elo_change=allow_elo,
                casual_cap=casual_cap,
            )
        if not p2_profile.is_guest:
            apply_promax_rating_update(
                p2_profile,
                match_id=match.id,
                opponent_rating=r1 if not p1_profile.is_guest else 1200,
                score=s2,
                mode=match.mode,
                ply=ply,
                walls_remaining=w2,
                allow_elo_change=allow_elo,
                casual_cap=casual_cap,
            )
    else:
        ratings_snapshot = [p.elo_rating for p in profiles]
        for idx, (u, prof) in enumerate(zip(players, profiles)):
            if match.winner_id is None:
                prof.draws += 1
                sc = 0.5
            elif u.id == match.winner_id:
                prof.wins += 1
                sc = 1.0
            else:
                prof.losses += 1
                sc = 0.0

            if not prof.is_guest:
                other_ratings = [r for i, r in enumerate(ratings_snapshot) if i != idx]
                avg_opp = round(sum(other_ratings) / len(other_ratings)) if other_ratings else 1200
                walls_rem = (
                    int(state_players[idx].get("wallsRemaining", 0))
                    if idx < len(state_players)
                    else 0
                )
                apply_promax_rating_update(
                    prof,
                    match_id=match.id,
                    opponent_rating=avg_opp,
                    score=sc,
                    mode="four_player",
                    ply=ply,
                    walls_remaining=walls_rem,
                    is_four_player=True,
                )

    for prof in profiles:
        prof.save()

    match.rating_processed = True
    match.save(update_fields=["rating_processed"])

    for u, prof in zip(players, profiles):
        evaluate_match_achievements(prof, match.mode, match.winner_id == u.id)

    if match.room:
        match.room.status = "finished"
        match.room.save(update_fields=["status", "updated_at"])

    _notify_tournament_if_linked(match)


def finalize_timeout_if_needed(match: GameMatch) -> bool:
    """Checks server clock and eliminates/finalizes if the active player ran out of time."""
    if match.status != "playing":
        return False
    clocks, timed_out_idx = compute_live_clocks(match)
    if timed_out_idx is None:
        return False

    engine_state = dict_to_engine_state(match.state_json)
    next_engine = eliminate_player(engine_state, timed_out_idx, "timeout")
    next_dict = engine_state_to_dict(next_engine, match.state_json["players"])
    now = timezone.now()

    match.clocks_ms = clocks
    match.state_json = next_dict
    match.current_player_index = next_engine.current_player_index
    match.state_version += 1

    if next_engine.status == "finished":
        players = match.get_players()
        match.status = "finished"
        match.winner = players[next_engine.winner_id] if next_engine.winner_id is not None else None
        match.win_reason = "timeout"
        match.finished_at = now
        match.last_turn_started_at = None
        match.save()
        process_elo_and_stats(match)
        return True

    match.last_turn_started_at = now
    match.save()
    return True


def reconcile_rematch_expiry(match: GameMatch) -> bool:
    """Marks any expired pending rematch request as expired and bumps match state_version."""
    now = timezone.now()
    expired = list(
        MatchRematchRequest.objects.filter(
            match=match, status="pending", expires_at__lte=now
        )
    )
    if not expired:
        return False
    for req in expired:
        req.status = "expired"
        req.save(update_fields=["status", "updated_at"])
    if match.rematch_requested_by_id is not None and not match.rematch_match_id:
        match.rematch_requested_by = None
        match.state_version += 1
        match.save(update_fields=["rematch_requested_by", "state_version", "updated_at"])
    return True


def _serialize_rematch_state(
    match: GameMatch,
    seat_by_uid: Dict[int, int],
    player_profiles: List[PlayerProfile],
    viewer_seat: Optional[int],
) -> Dict[str, Any]:
    now = timezone.now()
    latest = match.rematch_requests.order_by("-created_at").first()
    can_request = (
        match.status == "finished"
        and match.mode != "tournament"
        and match.rematch_match_id is None
        and viewer_seat is not None
    )
    offline_cutoff = now - timedelta(seconds=OPPONENT_OFFLINE_GRACE_SEC)
    opponent_disconnected = False
    if viewer_seat is not None:
        for idx, prof in enumerate(player_profiles):
            if idx != viewer_seat and prof.last_seen and prof.last_seen < offline_cutoff:
                opponent_disconnected = True
                break

    required_seats = list(range(len(player_profiles)))
    if latest is None:
        return {
            "id": None,
            "status": "accepted" if match.rematch_match_id else "none",
            "requested_by_seat": seat_by_uid.get(match.rematch_requested_by_id),
            "accepted_seats": (
                required_seats
                if match.rematch_match_id
                else (
                    [seat_by_uid[match.rematch_requested_by_id]]
                    if match.rematch_requested_by_id in seat_by_uid
                    else []
                )
            ),
            "required_seats": required_seats,
            "declined_by_seat": None,
            "expires_at": None,
            "timeout_sec": REMATCH_TIMEOUT_SEC,
            "resulting_match_id": str(match.rematch_match_id) if match.rematch_match_id else None,
            "can_request": can_request,
            "opponent_disconnected": opponent_disconnected,
        }

    accepted_seats = [
        seat_by_uid[uid] for uid in (latest.accepted_user_ids or []) if uid in seat_by_uid
    ]
    effective_status = latest.status
    if effective_status == "pending" and latest.expires_at <= now:
        effective_status = "expired"

    return {
        "id": str(latest.id),
        "status": effective_status,
        "requested_by_seat": seat_by_uid.get(latest.requested_by_id),
        "accepted_seats": accepted_seats,
        "required_seats": required_seats,
        "declined_by_seat": seat_by_uid.get(latest.declined_by_id),
        "expires_at": latest.expires_at.isoformat() if latest.expires_at else None,
        "timeout_sec": REMATCH_TIMEOUT_SEC,
        "resulting_match_id": (
            str(latest.resulting_match_id)
            if latest.resulting_match_id
            else (str(match.rematch_match_id) if match.rematch_match_id else None)
        ),
        "can_request": can_request and effective_status != "pending",
        "opponent_disconnected": opponent_disconnected,
    }


def _serialize_tournament_context(match: GameMatch, request_user=None) -> Optional[Dict[str, Any]]:
    if match.mode != "tournament":
        return None
    try:
        from apps.tournaments.models import TournamentMatch

        tm = (
            TournamentMatch.objects.select_related("tournament", "tournament__winner", "winner")
            .filter(game_match=match)
            .first()
        )
    except Exception:
        return None
    if tm is None:
        return None

    tournament = tm.tournament
    viewer_outcome: Optional[str] = None
    if match.status == "finished" and request_user and request_user.is_authenticated:
        if tournament.status == "finished" and tournament.winner_id == request_user.id:
            viewer_outcome = "champion"
        elif tm.winner_id == request_user.id:
            viewer_outcome = "advanced" if tournament.format == "single_elimination" else "won_round"
        elif tm.winner_id is not None and request_user.id in (tm.player1_id, tm.player2_id):
            viewer_outcome = "eliminated" if tournament.format == "single_elimination" else "lost_round"
        elif request_user.id in (tm.player1_id, tm.player2_id):
            viewer_outcome = "completed"

    champion_name: Optional[str] = None
    if tournament.winner:
        champion_name = get_or_create_profile(tournament.winner).display_name

    return {
        "tournament_id": str(tournament.id),
        "tournament_title": tournament.title,
        "round_number": tm.round_number,
        "format": tournament.format,
        "tournament_status": tournament.status,
        "viewer_outcome": viewer_outcome,
        "champion_name": champion_name,
    }


def serialize_match_state(match: GameMatch, request_user=None) -> Dict[str, Any]:
    clocks, _ = compute_live_clocks(match)
    players = match.get_players()
    seat_by_uid = {u.id: idx for idx, u in enumerate(players)}

    moves = [
        {
            "ply": m.ply,
            "playerId": seat_by_uid.get(m.player_id, 0),
            "action": m.payload,
            "notation": m.notation,
            "timestamp": int(m.created_at.timestamp() * 1000),
        }
        for m in match.moves.all().order_by("ply")
    ]
    state = dict(match.state_json)
    state["moveHistory"] = moves

    profile_objs = [get_or_create_profile(u) for u in players]
    profiles = [serialize_profile(p) for p in profile_objs]

    viewer_seat: Optional[int] = None
    if request_user and request_user.is_authenticated:
        viewer_seat = seat_by_uid.get(request_user.id)

    duration_sec: Optional[int] = None
    if match.finished_at and match.created_at:
        duration_sec = max(0, int((match.finished_at - match.created_at).total_seconds()))

    state_players = state.get("players", [])
    barricades_used = [
        max(0, match.walls_per_player - int(state_players[idx].get("wallsRemaining", match.walls_per_player)))
        if idx < len(state_players)
        else 0
        for idx in range(len(players))
    ]

    rating_changes: Optional[Dict[str, Dict[str, Any]]] = None
    if match.status == "finished":
        rh_rows = RatingHistory.objects.filter(match_id=match.id).select_related("player")
        changes_map: Dict[str, Dict[str, Any]] = {}
        for row in rh_rows:
            seat = seat_by_uid.get(row.player.user_id)
            if seat is not None:
                changes_map[str(seat)] = {
                    "rating_before": row.rating_before,
                    "rating_after": row.rating_after,
                    "delta": row.delta,
                    "rp_delta": row.rp_delta,
                    "mode": row.mode,
                    "breakdown": row.breakdown_json or {},
                }
        if changes_map:
            rating_changes = changes_map

    unlocked_achievements: List[Dict[str, str]] = []
    if match.status == "finished" and viewer_seat is not None and match.finished_at:
        viewer_profile = profile_objs[viewer_seat]
        window_start = match.created_at
        window_end = match.finished_at + timedelta(seconds=15)
        unlocked_qs = (
            PlayerAchievement.objects.filter(
                player=viewer_profile,
                unlocked_at__gte=window_start,
                unlocked_at__lte=window_end,
            )
            .select_related("achievement")
            .order_by("unlocked_at")
        )
        unlocked_achievements = [
            {
                "code": ua.achievement.code,
                "title": ua.achievement.title,
                "description": ua.achievement.description,
                "icon": ua.achievement.icon,
            }
            for ua in unlocked_qs
        ]

    rematch_info = _serialize_rematch_state(match, seat_by_uid, profile_objs, viewer_seat)
    tournament_ctx = _serialize_tournament_context(match, request_user)
    head_to_head = compute_head_to_head(match)

    return {
        "id": str(match.id),
        "room_code": match.room.code if match.room else None,
        "mode": match.mode,
        "player_count": match.player_count,
        "status": match.status,
        "board_size": match.board_size,
        "walls_per_player": match.walls_per_player,
        "time_control_sec": match.time_control_sec,
        "increment_sec": match.increment_sec,
        "state_version": match.state_version,
        "state": state,
        "clocks_ms": clocks,
        "players": profiles,
        "viewer_seat": viewer_seat,
        "is_spectator": viewer_seat is None,
        "draw_offered_by_seat": seat_by_uid.get(match.draw_offered_by_id),
        "rematch_requested_by_seat": rematch_info["requested_by_seat"] if rematch_info["status"] == "pending" else None,
        "rematch_match_id": rematch_info["resulting_match_id"],
        "rematch": rematch_info,
        "winner_seat": seat_by_uid.get(match.winner_id),
        "win_reason": match.win_reason,
        "is_public_replay": match.is_public_replay,
        "barricades_used": barricades_used,
        "rating_changes": rating_changes,
        "unlocked_achievements": unlocked_achievements,
        "tournament_context": tournament_ctx,
        "head_to_head": head_to_head,
        "reactions": get_match_reactions(str(match.id)),
        "created_at": match.created_at.isoformat(),
        "finished_at": match.finished_at.isoformat() if match.finished_at else None,
        "duration_sec": duration_sec,
    }


def serialize_replay_bundle(match: GameMatch, request_user=None) -> Dict[str, Any]:
    players = match.get_players()
    profiles = [get_or_create_profile(u) for u in players]
    seat_by_uid = {u.id: idx for idx, u in enumerate(players)}

    if len(profiles) == 4:
        initial_state = initial_state_dict(
            match.board_size,
            match.walls_per_player,
            profiles[0].display_name,
            profiles[1].display_name,
            profiles[2].display_name,
            profiles[3].display_name,
        )
    else:
        initial_state = initial_state_dict(
            match.board_size,
            match.walls_per_player,
            profiles[0].display_name,
            profiles[1].display_name,
        )

    moves = [
        {
            "ply": m.ply,
            "playerId": seat_by_uid.get(m.player_id, 0),
            "action": m.payload,
            "notation": m.notation,
            "timestamp": int(m.created_at.timestamp() * 1000),
        }
        for m in match.moves.all().order_by("ply")
    ]
    is_participant = bool(
        request_user and request_user.is_authenticated and request_user.id in seat_by_uid
    )
    return {
        "id": str(match.id),
        "mode": match.mode,
        "player_count": match.player_count,
        "status": match.status,
        "board_size": match.board_size,
        "walls_per_player": match.walls_per_player,
        "time_control_sec": match.time_control_sec,
        "increment_sec": match.increment_sec,
        "is_public_replay": match.is_public_replay,
        "can_toggle_privacy": is_participant,
        "players": [serialize_profile(p) for p in profiles],
        "winner_seat": seat_by_uid.get(match.winner_id),
        "win_reason": match.win_reason,
        "initial_state": initial_state,
        "moves": moves,
        "total_plies": len(moves),
        "created_at": match.created_at.isoformat(),
        "finished_at": match.finished_at.isoformat() if match.finished_at else None,
    }


def apply_authoritative_move(
    match_id,
    user,
    action: Dict[str, Any],
    expected_version: Optional[int] = None,
    client_action_id: Optional[str] = None,
) -> Tuple[GameMatch, Optional[str], int]:
    """Transaction-safe, server-authoritative, idempotent move execution for 2P & 4P matches."""

    clean_action_id = (
        str(client_action_id).strip()[:64]
        if client_action_id and str(client_action_id).strip()
        else None
    )

    def _execute() -> Tuple[GameMatch, Optional[str], int]:
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                match = GameMatch.objects.select_for_update().get(id=match_id)
            except GameMatch.DoesNotExist:
                return None, "Match not found.", 404  # type: ignore[return-value]

            # Idempotent retry check: already-committed client_action_id returns 200 cleanly
            if clean_action_id and GameMove.objects.filter(
                match=match, player=user, client_action_id=clean_action_id
            ).exists():
                return match, None, 200

            if finalize_timeout_if_needed(match):
                return match, "Time expired before move was processed.", 409

            if match.status != "playing":
                return match, "This match has already finished.", 400

            seat = match.seat_for_user(user.id)
            if seat is None:
                return match, "Spectators cannot submit moves.", 403

            if expected_version is not None and int(expected_version) != match.state_version:
                return match, "Stale state version; refresh and retry.", 409

            if match.current_player_index != seat:
                return match, "It is not your turn.", 409

            engine_state = dict_to_engine_state(match.state_json)
            if engine_state.players[seat].eliminated:
                return match, "You have been eliminated from this match.", 403

            try:
                next_engine_state = apply_move(engine_state, action)
            except (ValueError, KeyError, TypeError) as exc:
                return match, str(exc), 400

            now = timezone.now()
            clocks, _ = compute_live_clocks(match, now)
            if match.time_control_sec > 0 and match.last_turn_started_at is not None:
                clocks[seat] += match.increment_sec * 1000

            notation = move_notation(action, match.board_size)
            try:
                GameMove.objects.create(
                    match=match,
                    ply=next_engine_state.ply,
                    player=user,
                    action_type=action["type"],
                    payload=action,
                    notation=notation,
                    client_action_id=clean_action_id,
                )
            except IntegrityError:
                match.refresh_from_db()
                if clean_action_id and GameMove.objects.filter(
                    match=match, player=user, client_action_id=clean_action_id
                ).exists():
                    return match, None, 200
                return match, "Concurrent move conflict; state refreshed.", 409

            next_dict = engine_state_to_dict(next_engine_state, match.state_json["players"])
            match.state_json = next_dict
            match.current_player_index = next_engine_state.current_player_index
            match.clocks_ms = clocks
            match.last_turn_started_at = now if next_engine_state.status == "playing" else None
            match.draw_offered_by = None
            match.state_version += 1

            if next_engine_state.status == "finished":
                players = match.get_players()
                match.status = "finished"
                match.winner = (
                    players[next_engine_state.winner_id]
                    if next_engine_state.winner_id is not None
                    else None
                )
                match.win_reason = next_engine_state.win_reason or "goal_reached"
                match.finished_at = now

            match.save()
            if match.status == "finished":
                process_elo_and_stats(match)

            return match, None, 200

    return run_with_sqlite_retry(_execute)


# Lightweight spectator presence tracker (in-memory per WSGI worker, 45s TTL)
_SPECTATOR_SESSIONS: Dict[str, Dict[str, float]] = {}
_SPECTATOR_TTL_SEC = 45.0
_LAST_LIFECYCLE_SWEEP: float = 0.0


def record_match_spectator(match_id: str, viewer_key: str) -> None:
    now_ts = time.monotonic()
    bucket = _SPECTATOR_SESSIONS.setdefault(str(match_id), {})
    bucket[viewer_key] = now_ts
    stale = [k for k, ts in bucket.items() if now_ts - ts > _SPECTATOR_TTL_SEC]
    for k in stale:
        bucket.pop(k, None)


def get_match_spectator_count(match_id: str) -> int:
    now_ts = time.monotonic()
    bucket = _SPECTATOR_SESSIONS.get(str(match_id))
    if not bucket:
        return 0
    stale = [k for k, ts in bucket.items() if now_ts - ts > _SPECTATOR_TTL_SEC]
    for k in stale:
        bucket.pop(k, None)
    return len(bucket)


def get_total_spectator_count() -> int:
    now_ts = time.monotonic()
    unique_viewers: set[str] = set()
    for match_id, bucket in list(_SPECTATOR_SESSIONS.items()):
        stale = [k for k, ts in bucket.items() if now_ts - ts > _SPECTATOR_TTL_SEC]
        for k in stale:
            bucket.pop(k, None)
        unique_viewers.update(bucket.keys())
        if not bucket:
            _SPECTATOR_SESSIONS.pop(match_id, None)
    return len(unique_viewers)


def sweep_stale_lifecycle(*, force: bool = False) -> Dict[str, int]:
    """Expires abandoned waiting rooms, stale matchmaking tickets, and timed-out/abandoned matches.

    Preserves legitimate match histories — never deletes completed matches.
    """
    global _LAST_LIFECYCLE_SWEEP
    from datetime import timedelta
    from django.conf import settings as dj_settings
    from apps.matchmaking.models import MatchmakingTicket

    now_mono = time.monotonic()
    if not force and (now_mono - _LAST_LIFECYCLE_SWEEP) < 10.0:
        return {"expired_rooms": 0, "expired_tickets": 0, "timed_out_matches": 0, "abandoned_matches": 0}
    _LAST_LIFECYCLE_SWEEP = now_mono

    now = timezone.now()
    room_cutoff = now - timedelta(minutes=getattr(dj_settings, "PATHCLASH_ROOM_EXPIRY_MINUTES", 15))
    queue_cutoff = now - timedelta(minutes=getattr(dj_settings, "PATHCLASH_QUEUE_EXPIRY_MINUTES", 5))
    abandon_cutoff = now - timedelta(minutes=getattr(dj_settings, "PATHCLASH_MATCH_ABANDON_MINUTES", 15))

    expired_rooms = GameRoom.objects.filter(
        status__in=["waiting", "ready"], updated_at__lt=room_cutoff
    ).update(status="expired", start_countdown_until=None, updated_at=now)
    expired_tickets = MatchmakingTicket.objects.filter(
        status="searching", updated_at__lt=queue_cutoff
    ).update(status="cancelled", updated_at=now)

    timed_out_matches = 0
    abandoned_matches = 0
    playing_ids = list(
        GameMatch.objects.filter(status="playing").values_list("id", flat=True)[:100]
    )
    for mid in playing_ids:
        def _check_one():
            nonlocal timed_out_matches, abandoned_matches
            with transaction.atomic():
                try:
                    m = GameMatch.objects.select_for_update().get(id=mid)
                except GameMatch.DoesNotExist:
                    return
                if m.status != "playing":
                    return
                if finalize_timeout_if_needed(m):
                    timed_out_matches += 1
                    return
                if m.updated_at < abandon_cutoff:
                    p_ids = [u.id for u in m.get_players()]
                    any_recent = PlayerProfile.objects.filter(
                        user_id__in=p_ids, last_seen__gte=abandon_cutoff
                    ).exists()
                    if not any_recent:
                        state = dict(m.state_json)
                        state["status"] = "abandoned"
                        state["winReason"] = "abandoned"
                        m.state_json = state
                        m.status = "abandoned"
                        m.win_reason = "abandoned"
                        m.finished_at = now
                        m.last_turn_started_at = None
                        m.state_version += 1
                        m.save()
                        if m.room:
                            m.room.status = "finished"
                            m.room.save(update_fields=["status", "updated_at"])
                        abandoned_matches += 1
        try:
            run_with_sqlite_retry(_check_one)
        except Exception:
            continue

    return {
        "expired_rooms": expired_rooms,
        "expired_tickets": expired_tickets,
        "timed_out_matches": timed_out_matches,
        "abandoned_matches": abandoned_matches,
    }


def compute_match_checksum(match: GameMatch) -> str:
    """Deterministic short integrity checksum over authoritative match state."""
    import hashlib
    import json

    canonical = json.dumps(
        {
            "id": str(match.id),
            "v": match.state_version,
            "s": match.status,
            "ply": match.state_json.get("ply", 0),
            "cur": match.current_player_index,
            "walls": len(match.state_json.get("walls", [])),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12]


# Lightweight lock-free in-memory reaction stream per match (60s TTL, max 20 items)
ALLOWED_REACTION_EMOJIS = {
    "🧱", "🤔", "🔥", "👏", "⚡", "🎯", "😮", "😂", "🧠", "👑", "💪", "🙌"
}
ALLOWED_REACTION_LABELS = {
    "", "Nice wall!", "Thinking...", "Close!", "GG", "Fast!", "Nice move!"
}
_MATCH_REACTIONS: Dict[str, List[Dict[str, Any]]] = {}
_MATCH_REACTION_SEQ: Dict[str, int] = {}
_REACTION_TTL_SEC = 60.0


def record_match_reaction(
    match_id: str,
    seat: int,
    sender_name: str,
    emoji: str,
    label: str = "",
) -> Dict[str, Any]:
    mid = str(match_id)
    now_mono = time.monotonic()
    seq = _MATCH_REACTION_SEQ.get(mid, 0) + 1
    _MATCH_REACTION_SEQ[mid] = seq
    item = {
        "seq": seq,
        "seat": seat,
        "sender_name": sender_name,
        "emoji": emoji,
        "label": label,
        "ts": int(time.time() * 1000),
        "_mono": now_mono,
    }
    bucket = _MATCH_REACTIONS.setdefault(mid, [])
    bucket.append(item)
    cutoff = now_mono - _REACTION_TTL_SEC
    pruned = [r for r in bucket if r["_mono"] >= cutoff][-20:]
    _MATCH_REACTIONS[mid] = pruned
    return {k: v for k, v in item.items() if k != "_mono"}


def get_match_reactions(match_id: str, since_seq: int = 0) -> List[Dict[str, Any]]:
    mid = str(match_id)
    bucket = _MATCH_REACTIONS.get(mid)
    if not bucket:
        return []
    cutoff = time.monotonic() - _REACTION_TTL_SEC
    pruned = [r for r in bucket if r["_mono"] >= cutoff]
    if pruned:
        _MATCH_REACTIONS[mid] = pruned
    else:
        _MATCH_REACTIONS.pop(mid, None)
    return [
        {k: v for k, v in r.items() if k != "_mono"}
        for r in pruned
        if r["seq"] > since_seq
    ]


def compute_head_to_head(match: GameMatch) -> Optional[Dict[str, int]]:
    """Computes 2-player head-to-head rivalry stats between seat 0 (player1) and seat 1 (player2)."""
    if match.player_count != 2 or not match.player1_id or not match.player2_id:
        return None
    p1_id = match.player1_id
    p2_id = match.player2_id
    finished_winners = list(
        GameMatch.objects.filter(
            player_count=2,
            status="finished",
        )
        .filter(
            Q(player1_id=p1_id, player2_id=p2_id) | Q(player1_id=p2_id, player2_id=p1_id)
        )
        .values_list("winner_id", flat=True)
    )
    p1_wins = sum(1 for wid in finished_winners if wid == p1_id)
    p2_wins = sum(1 for wid in finished_winners if wid == p2_id)
    draws = sum(1 for wid in finished_winners if wid is None)
    return {
        "p1_wins": p1_wins,
        "p2_wins": p2_wins,
        "draws": draws,
        "total": len(finished_winners),
    }
