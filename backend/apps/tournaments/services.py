"""Server-authoritative tournament pairing, bracket progression, and standings."""

from __future__ import annotations

import math
from typing import List

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.achievements import award_achievement
from apps.accounts.views import get_or_create_profile, serialize_profile
from apps.games.models import GameMatch
from apps.games.services import (
    acquire_sqlite_write_lock,
    create_match_from_players,
    run_with_sqlite_retry,
)
from .models import Tournament, TournamentMatch, TournamentParticipant


def _spawn_match_for_slot(tournament: Tournament, tm: TournamentMatch) -> None:
    if tm.game_match_id is not None or not tm.player1 or not tm.player2:
        return
    gm = create_match_from_players(
        player1=tm.player1,
        player2=tm.player2,
        mode="tournament",
        board_size=tournament.board_size,
        walls_per_player=tournament.walls_per_player,
        time_control_sec=tournament.time_control_sec,
        increment_sec=tournament.increment_sec,
    )
    tm.game_match = gm
    tm.status = "active"
    tm.save(update_fields=["game_match", "status", "updated_at"])


def start_tournament(tournament_id, requesting_user) -> tuple[Tournament | None, str | None, int]:
    """Atomically seeds participants and creates initial round matches."""

    def _start():
        with transaction.atomic():
            acquire_sqlite_write_lock()
            try:
                tournament = Tournament.objects.select_for_update().get(id=tournament_id)
            except Tournament.DoesNotExist:
                return None, "Tournament not found.", 404

            if tournament.host_id != requesting_user.id:
                return None, "Only the tournament host can start this tournament.", 403

            if tournament.status != "registration":
                return tournament, None, 200

            entries = list(
                TournamentParticipant.objects.select_for_update()
                .filter(tournament=tournament)
                .select_related("user")
            )
            if len(entries) < 2:
                return None, "At least 2 players are required to start a tournament.", 400

            # Seed by Elo descending, then join time
            entries.sort(
                key=lambda e: (-get_or_create_profile(e.user).elo_rating, e.joined_at)
            )
            for idx, entry in enumerate(entries, start=1):
                entry.seed = idx
                entry.save(update_fields=["seed"])
                award_achievement(get_or_create_profile(entry.user), "tournament_entrant")

            tournament.status = "active"
            tournament.current_round = 1
            tournament.started_at = timezone.now()
            tournament.save(update_fields=["status", "current_round", "started_at"])

            if tournament.format == "single_elimination":
                _create_single_elim_round_one(tournament, entries)
            else:
                _create_round_robin_schedule(tournament, entries)

            return tournament, None, 200

    return run_with_sqlite_retry(_start)


def _create_single_elim_round_one(
    tournament: Tournament, entries: List[TournamentParticipant]
) -> None:
    n = len(entries)
    bracket_size = 1 << math.ceil(math.log2(max(2, n)))
    slots = bracket_size // 2

    # Pair highest seed vs lowest seed (byes go to top seeds)
    for slot in range(slots):
        p1 = entries[slot].user if slot < n else None
        opp_idx = bracket_size - 1 - slot
        p2 = entries[opp_idx].user if opp_idx < n else None

        if p1 and p2:
            tm, _ = TournamentMatch.objects.get_or_create(
                tournament=tournament,
                round_number=1,
                bracket_slot=slot,
                defaults={"player1": p1, "player2": p2, "status": "pending"},
            )
            _spawn_match_for_slot(tournament, tm)
        elif p1 and not p2:
            TournamentMatch.objects.get_or_create(
                tournament=tournament,
                round_number=1,
                bracket_slot=slot,
                defaults={
                    "player1": p1,
                    "player2": None,
                    "winner": p1,
                    "status": "bye",
                    "result_processed": True,
                },
            )


def _create_round_robin_schedule(
    tournament: Tournament, entries: List[TournamentParticipant]
) -> None:
    users = [e.user for e in entries]
    if len(users) % 2 == 1:
        users.append(None)  # Bye placeholder

    num_players = len(users)
    num_rounds = num_players - 1
    half = num_players // 2

    rotation = list(users)
    for r in range(1, num_rounds + 1):
        slot = 0
        for i in range(half):
            u1 = rotation[i]
            u2 = rotation[num_players - 1 - i]
            if u1 is not None and u2 is not None:
                tm, _ = TournamentMatch.objects.get_or_create(
                    tournament=tournament,
                    round_number=r,
                    bracket_slot=slot,
                    defaults={"player1": u1, "player2": u2, "status": "pending"},
                )
                _spawn_match_for_slot(tournament, tm)
                slot += 1
        # Circle rotation (keep index 0 fixed)
        rotation = [rotation[0]] + [rotation[-1]] + rotation[1:-1]


def handle_tournament_match_finished(game_match: GameMatch) -> None:
    """Idempotently records tournament match outcome and advances brackets/standings."""
    try:
        tm_ref = TournamentMatch.objects.get(game_match=game_match)
    except TournamentMatch.DoesNotExist:
        return

    with transaction.atomic():
        acquire_sqlite_write_lock()
        tm = TournamentMatch.objects.select_for_update().get(id=tm_ref.id)
        if tm.result_processed:
            return

        tournament = Tournament.objects.select_for_update().get(id=tm.tournament_id)

        p1_entry = TournamentParticipant.objects.select_for_update().filter(
            tournament=tournament, user_id=tm.player1_id
        ).first()
        p2_entry = TournamentParticipant.objects.select_for_update().filter(
            tournament=tournament, user_id=tm.player2_id
        ).first()

        winner_user = game_match.winner
        # In single elimination, if a draw occurs, higher seed (player1) advances cleanly
        if winner_user is None and tournament.format == "single_elimination":
            winner_user = tm.player1

        tm.winner = winner_user
        tm.status = "finished"
        tm.result_processed = True
        tm.save(update_fields=["winner", "status", "result_processed", "updated_at"])

        if winner_user is not None:
            if p1_entry and p2_entry:
                if winner_user.id == tm.player1_id:
                    p1_entry.wins += 1
                    p1_entry.points += 1.0
                    p2_entry.losses += 1
                    if tournament.format == "single_elimination":
                        p2_entry.eliminated = True
                else:
                    p2_entry.wins += 1
                    p2_entry.points += 1.0
                    p1_entry.losses += 1
                    if tournament.format == "single_elimination":
                        p1_entry.eliminated = True
                p1_entry.save(update_fields=["wins", "losses", "points", "eliminated"])
                p2_entry.save(update_fields=["wins", "losses", "points", "eliminated"])
        else:
            if p1_entry:
                p1_entry.draws += 1
                p1_entry.points += 0.5
                p1_entry.save(update_fields=["draws", "points"])
            if p2_entry:
                p2_entry.draws += 1
                p2_entry.points += 0.5
                p2_entry.save(update_fields=["draws", "points"])

        if tournament.format == "single_elimination":
            _advance_single_elimination_if_ready(tournament, tm.round_number)
        else:
            _finalize_round_robin_if_complete(tournament)


def _advance_single_elimination_if_ready(tournament: Tournament, completed_round: int) -> None:
    round_matches = list(
        TournamentMatch.objects.select_for_update()
        .filter(tournament=tournament, round_number=completed_round)
        .order_by("bracket_slot")
    )
    if not round_matches or any(m.status not in ("finished", "bye") for m in round_matches):
        return

    winners = [m.winner for m in round_matches if m.winner is not None]
    if len(winners) <= 1:
        champ = winners[0] if winners else None
        tournament.status = "finished"
        tournament.winner = champ
        tournament.finished_at = timezone.now()
        tournament.save(update_fields=["status", "winner", "finished_at"])
        if champ:
            award_achievement(get_or_create_profile(champ), "tournament_champion")
        return

    next_round = completed_round + 1
    tournament.current_round = next_round
    tournament.save(update_fields=["current_round"])

    for slot in range(0, len(winners), 2):
        p1 = winners[slot]
        p2 = winners[slot + 1] if slot + 1 < len(winners) else None
        bracket_slot = slot // 2
        if p2 is not None:
            try:
                tm, created = TournamentMatch.objects.get_or_create(
                    tournament=tournament,
                    round_number=next_round,
                    bracket_slot=bracket_slot,
                    defaults={"player1": p1, "player2": p2, "status": "pending"},
                )
            except IntegrityError:
                tm = TournamentMatch.objects.get(
                    tournament=tournament, round_number=next_round, bracket_slot=bracket_slot
                )
            _spawn_match_for_slot(tournament, tm)
        else:
            TournamentMatch.objects.get_or_create(
                tournament=tournament,
                round_number=next_round,
                bracket_slot=bracket_slot,
                defaults={
                    "player1": p1,
                    "player2": None,
                    "winner": p1,
                    "status": "bye",
                    "result_processed": True,
                },
            )


def _finalize_round_robin_if_complete(tournament: Tournament) -> None:
    remaining = TournamentMatch.objects.filter(tournament=tournament).exclude(
        status__in=("finished", "bye")
    ).count()
    if remaining > 0:
        return

    top = (
        TournamentParticipant.objects.filter(tournament=tournament)
        .select_related("user")
        .order_by("-points", "-wins", "seed")
        .first()
    )
    tournament.status = "finished"
    tournament.winner = top.user if top else None
    tournament.finished_at = timezone.now()
    tournament.save(update_fields=["status", "winner", "finished_at"])
    if top:
        award_achievement(get_or_create_profile(top.user), "tournament_champion")


def serialize_tournament_summary(tournament: Tournament, request_user=None) -> dict:
    participants_count = tournament.participants.count()
    is_joined = bool(
        request_user
        and request_user.is_authenticated
        and tournament.participants.filter(user=request_user).exists()
    )
    is_host = bool(
        request_user and request_user.is_authenticated and tournament.host_id == request_user.id
    )
    return {
        "id": str(tournament.id),
        "title": tournament.title,
        "description": tournament.description,
        "format": tournament.format,
        "visibility": tournament.visibility,
        "invite_code": tournament.invite_code if (tournament.visibility == "public" or is_joined or is_host) else None,
        "season_label": tournament.season_label,
        "max_participants": tournament.max_participants,
        "participants_count": participants_count,
        "board_size": tournament.board_size,
        "walls_per_player": tournament.walls_per_player,
        "time_control_sec": tournament.time_control_sec,
        "increment_sec": tournament.increment_sec,
        "status": tournament.status,
        "current_round": tournament.current_round,
        "host": serialize_profile(get_or_create_profile(tournament.host)),
        "winner": serialize_profile(get_or_create_profile(tournament.winner)) if tournament.winner else None,
        "is_joined": is_joined,
        "is_host": is_host,
        "created_at": tournament.created_at.isoformat(),
        "started_at": tournament.started_at.isoformat() if tournament.started_at else None,
        "finished_at": tournament.finished_at.isoformat() if tournament.finished_at else None,
    }


def serialize_tournament_detail(tournament: Tournament, request_user=None) -> dict:
    summary = serialize_tournament_summary(tournament, request_user)
    entries = list(
        tournament.participants.select_related("user").order_by("-points", "-wins", "seed", "joined_at")
    )
    matches = list(
        tournament.matches.select_related("player1", "player2", "winner", "game_match").order_by(
            "round_number", "bracket_slot"
        )
    )
    summary["participants"] = [
        {
            "seed": e.seed,
            "points": e.points,
            "wins": e.wins,
            "draws": e.draws,
            "losses": e.losses,
            "eliminated": e.eliminated,
            "profile": serialize_profile(get_or_create_profile(e.user)),
        }
        for e in entries
    ]
    summary["matches"] = [
        {
            "id": str(m.id),
            "round_number": m.round_number,
            "bracket_slot": m.bracket_slot,
            "status": m.status,
            "game_match_id": str(m.game_match_id) if m.game_match_id else None,
            "player1": serialize_profile(get_or_create_profile(m.player1)) if m.player1 else None,
            "player2": serialize_profile(get_or_create_profile(m.player2)) if m.player2 else None,
            "winner": serialize_profile(get_or_create_profile(m.winner)) if m.winner else None,
        }
        for m in matches
    ]
    return summary
