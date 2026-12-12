from django.contrib import admin
from .models import PlayerPuzzleStats, Puzzle, PuzzleAttempt

admin.site.register(Puzzle)
admin.site.register(PuzzleAttempt)
admin.site.register(PlayerPuzzleStats)
