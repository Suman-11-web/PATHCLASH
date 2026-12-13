import logging
import os

from django.apps import AppConfig
from django.db import OperationalError
from django.db.backends.signals import connection_created

logger = logging.getLogger(__name__)


def _configure_sqlite(sender, connection, **kwargs):
    """Configure SQLite pragmas with a safe fallback when WAL is unsupported.

    Some shared/networked WSGI filesystems (e.g., older NFS mounts) do not
    support SQLite WAL shm files. Set PATHCLASH_SQLITE_JOURNAL_MODE=DELETE
    to disable WAL explicitly; otherwise WAL is attempted and safely falls
    back to DELETE if SQLite rejects it.
    """
    if connection.vendor != "sqlite":
        return
    from django.conf import settings

    default_mode = "WAL" if getattr(settings, "DEBUG", False) else "DELETE"
    desired_mode = os.environ.get("PATHCLASH_SQLITE_JOURNAL_MODE", default_mode).strip().upper()
    if desired_mode not in ("WAL", "DELETE", "TRUNCATE", "PERSIST", "MEMORY"):
        desired_mode = "DELETE"
    with connection.cursor() as cursor:
        cursor.execute("PRAGMA busy_timeout=15000;")
        try:
            cursor.execute(f"PRAGMA journal_mode={desired_mode};")
            actual_mode = (cursor.fetchone() or [""])[0].upper()
            if actual_mode == "WAL":
                cursor.execute("PRAGMA synchronous=NORMAL;")
            else:
                cursor.execute("PRAGMA synchronous=FULL;")
        except OperationalError:
            logger.warning("SQLite journal_mode=%s unsupported; falling back to DELETE.", desired_mode)
            cursor.execute("PRAGMA journal_mode=DELETE;")
            cursor.execute("PRAGMA synchronous=FULL;")


class GamesConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.games"

    def ready(self) -> None:
        connection_created.connect(_configure_sqlite)
