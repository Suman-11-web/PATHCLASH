from django.urls import path
from .views import QueueCancelView, QueueJoinView, QueueStatusView

urlpatterns = [
    path("queue/", QueueJoinView.as_view(), name="matchmaking-join"),
    path("queue/<uuid:ticket_id>/", QueueStatusView.as_view(), name="matchmaking-status"),
    path("queue/<uuid:ticket_id>/cancel/", QueueCancelView.as_view(), name="matchmaking-cancel"),
]
