from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from apps.attempts.views import AnswerViewSet, AttemptViewSet
from apps.catalog.views import (
    DirectionViewSet,
    GroupViewSet,
    StudentViewSet,
    SubjectViewSet,
    UniversityViewSet,
)
from apps.exams.views import QuestionViewSet, TestViewSet, TicketTemplateViewSet

router = DefaultRouter()
router.register("universities", UniversityViewSet)
router.register("directions", DirectionViewSet, basename="direction")
router.register("subjects", SubjectViewSet, basename="subject")
router.register("groups", GroupViewSet, basename="group")
router.register("students", StudentViewSet, basename="student")
router.register("ticket-templates", TicketTemplateViewSet, basename="ticket-template")
router.register("tests", TestViewSet, basename="test")
router.register(r"tests/(?P<test_pk>\d+)/questions", QuestionViewSet, basename="test-question")
router.register("attempts", AttemptViewSet, basename="attempt")
router.register("answers", AnswerViewSet, basename="answer")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/reports/", include("apps.reports.urls")),
    path("api/t/", include("apps.attempts.urls")),
    path("api/", include(router.urls)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
