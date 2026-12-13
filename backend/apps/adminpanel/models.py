from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


DEFAULT_THEMES = [
    "midnight-navy",
    "obsidian-slate",
    "walnut-classic",
    "arctic-frost",
    "emerald-velvet",
    "cyber-indigo",
    "solar-sand",
]


class SystemConfig(models.Model):
    """Singleton platform configuration row (pk=1)."""

    maintenance_mode = models.BooleanField(default=False)
    maintenance_message = models.CharField(
        max_length=240,
        default="PathClash is undergoing scheduled maintenance. Please check back shortly.",
    )
    allow_guest_accounts = models.BooleanField(default=True)
    allow_registrations = models.BooleanField(default=True)
    default_walls_2p = models.PositiveSmallIntegerField(default=10)
    default_walls_4p = models.PositiveSmallIntegerField(default=5)
    enabled_themes_json = models.JSONField(default=list)
    max_active_rooms = models.PositiveIntegerField(default=200)
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="config_updates",
    )

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        from apps.adminpanel.middleware import invalidate_system_config_cache

        invalidate_system_config_cache()

    @classmethod
    def get_solo(cls) -> "SystemConfig":
        obj, _ = cls.objects.get_or_create(
            pk=1,
            defaults={"enabled_themes_json": list(DEFAULT_THEMES)},
        )
        if not obj.enabled_themes_json:
            obj.enabled_themes_json = list(DEFAULT_THEMES)
            obj.save(update_fields=["enabled_themes_json"])
        return obj


class Announcement(models.Model):
    SEVERITY_CHOICES = [
        ("info", "Info"),
        ("event", "Event"),
        ("warning", "Warning"),
    ]

    title = models.CharField(max_length=120)
    body = models.TextField(max_length=600)
    severity = models.CharField(max_length=16, choices=SEVERITY_CHOICES, default="info")
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="announcements_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class AdminAuditLog(models.Model):
    admin_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="admin_audit_logs",
    )
    action = models.CharField(max_length=64, db_index=True)
    target_type = models.CharField(max_length=48)
    target_id = models.CharField(max_length=80, blank=True, default="")
    summary = models.CharField(max_length=280)
    metadata_json = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class APIRequestMetric(models.Model):
    """Compact rolling API timing & error log for Super Admin observability."""

    path_group = models.CharField(max_length=80, db_index=True)
    method = models.CharField(max_length=10)
    status_code = models.PositiveSmallIntegerField(db_index=True)
    duration_ms = models.FloatField()
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at"]
