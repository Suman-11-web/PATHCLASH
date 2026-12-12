from django.urls import path
from .views import DailyPuzzleView, PuzzleAttemptView, PuzzleDetailView, PuzzleListView

urlpatterns = [
    path("", PuzzleListView.as_view(), name="puzzle-list"),
    path("daily/", DailyPuzzleView.as_view(), name="puzzle-daily"),
    path("<slug:slug>/", PuzzleDetailView.as_view(), name="puzzle-detail"),
    path("<slug:slug>/attempt/", PuzzleAttemptView.as_view(), name="puzzle-attempt"),
]
