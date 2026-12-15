"""Страница студента: /api/t/<code>/..."""
from django.urls import path

from . import views

urlpatterns = [
    path("<str:code>/", views.TestInfoView.as_view(), name="student-info"),
    path("<str:code>/start/", views.StartView.as_view(), name="student-start"),
    path("<str:code>/state/", views.StateView.as_view(), name="student-state"),
    path("<str:code>/questions/<int:position>/", views.QuestionView.as_view(), name="student-question"),
    path("<str:code>/answers/<int:position>/", views.AnswerView.as_view(), name="student-answer"),
    path("<str:code>/blur/", views.BlurView.as_view(), name="student-blur"),
    path("<str:code>/finish/", views.FinishView.as_view(), name="student-finish"),
    path("<str:code>/result/", views.ResultView.as_view(), name="student-result"),
]
