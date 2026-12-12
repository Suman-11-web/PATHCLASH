"""Safe dry-run cleanup command for verified automated test & abandoned guest data."""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import PlayerProfile
from apps.games.models import GameMatch, GameRoom
from apps.games.services import sweep_stale_lifecycle
from apps.matchmaking.models import MatchmakingTicket

User = get_user_model()


class Command(BaseCommand):
    help = (
        "Inspect and optionally clean up verified automated test / abandoned guest records. "
        "Runs in --dry-run mode by default; pass --confirm to apply deletions."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--confirm",
            action="store_true",
            help="Actually execute cleanup (otherwise runs in read-only dry-run mode).",
        )
        parser.add_argument(
            "--older-than-minutes",
            type=int,
            default=15,
            help="Minimum inactivity age in minutes for abandoned guest records (default: 15).",
        )

    def handle(self, *args, **options):
        confirm = bool(options["confirm"])
        age_min = max(1, int(options["older_than_minutes"]))
        cutoff = timezone.now() - timedelta(minutes=age_min)

        sweep_stats = sweep_stale_lifecycle(force=True)
        self.stdout.write(f"Lifecycle sweep: {sweep_stats}")

        # Verified abandoned guest matches (0-ply or abandoned with only guest_* players)
        abandoned_guest_matches = GameMatch.objects.filter(
            status="abandoned",
            updated_at__lt=cutoff,
            player1__username__startswith="guest_",
        ).filter(
            Q(player2__isnull=True) | Q(player2__username__startswith="guest_")
        )

        cancelled_guest_rooms = GameRoom.objects.filter(
            status="cancelled",
            updated_at__lt=cutoff,
            host__username__startswith="guest_",
        )

        stale_tickets = MatchmakingTicket.objects.filter(
            status="cancelled",
            updated_at__lt=cutoff,
        )

        # Guest accounts with 0 finished matches and inactive beyond cutoff
        finished_user_ids = set()
        for p1, p2, p3, p4 in GameMatch.objects.filter(status="finished").values_list(
            "player1_id", "player2_id", "player3_id", "player4_id"
        ):
            for uid in (p1, p2, p3, p4):
                if uid:
                    finished_user_ids.add(uid)

        active_user_ids = set()
        for p1, p2, p3, p4 in GameMatch.objects.filter(status="playing").values_list(
            "player1_id", "player2_id", "player3_id", "player4_id"
        ):
            for uid in (p1, p2, p3, p4):
                if uid:
                    active_user_ids.add(uid)

        protected_ids = finished_user_ids | active_user_ids
        idle_test_guests = PlayerProfile.objects.filter(
            is_guest=True,
            user__username__startswith="guest_",
            last_seen__lt=cutoff,
        ).exclude(user_id__in=protected_ids)

        summary = {
            "abandoned_guest_matches": abandoned_guest_matches.count(),
            "cancelled_guest_rooms": cancelled_guest_rooms.count(),
            "stale_tickets": stale_tickets.count(),
            "idle_test_guests_no_history": idle_test_guests.count(),
        }
        self.stdout.write(f"Matched verified test/abandoned records: {summary}")

        if not confirm:
            self.stdout.write(
                self.style.WARNING("DRY RUN: No records deleted. Re-run with --confirm to apply.")
            )
            return

        deleted_matches, _ = abandoned_guest_matches.delete()
        deleted_rooms, _ = cancelled_guest_rooms.delete()
        deleted_tickets, _ = stale_tickets.delete()
        guest_user_ids = list(idle_test_guests.values_list("user_id", flat=True))
        deleted_users, _ = User.objects.filter(id__in=guest_user_ids).delete()

        self.stdout.write(
            self.style.SUCCESS(
                f"Cleanup complete: matches={deleted_matches}, rooms={deleted_rooms}, "
                f"tickets={deleted_tickets}, guest_users={deleted_users}"
            )
        )
