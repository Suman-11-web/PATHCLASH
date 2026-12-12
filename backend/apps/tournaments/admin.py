from django.contrib import admin

from .models import Tournament, TournamentMatch, TournamentParticipant

admin.site.register(Tournament)
admin.site.register(TournamentParticipant)
admin.site.register(TournamentMatch)
