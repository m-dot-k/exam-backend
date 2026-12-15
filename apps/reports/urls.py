from django.urls import path

from . import views

urlpatterns = [
    path("tests/<int:pk>/", views.TestReportView.as_view(), name="test-report"),
    path("tests/<int:pk>/xlsx/", views.TestReportXlsxView.as_view(), name="test-report-xlsx"),
    path("tests/<int:pk>/tickets/", views.TicketsPrintView.as_view(), name="tickets-print"),
    path("results/", views.ResultsArchiveView.as_view(), name="results-archive"),
]
