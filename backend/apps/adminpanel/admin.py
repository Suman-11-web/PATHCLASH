from django.contrib import admin
from .models import AdminAuditLog, Announcement, APIRequestMetric, SystemConfig

admin.site.register(SystemConfig)
admin.site.register(Announcement)
admin.site.register(AdminAuditLog)
admin.site.register(APIRequestMetric)
