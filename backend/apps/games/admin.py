from django.contrib import admin
from .models import GameMatch, GameMove, GameRoom, RoomParticipant

admin.site.register(GameRoom)
admin.site.register(RoomParticipant)
admin.site.register(GameMatch)
admin.site.register(GameMove)
