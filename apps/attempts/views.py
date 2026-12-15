from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.exams.models import Test
from apps.utils import DetailSerializer, not_implemented

from .models import Answer, Attempt
from .serializers import (
    AnswerVerdictSerializer,
    AttemptSerializer,
    AttemptStateSerializer,
    BlurResponseSerializer,
    FinishResponseSerializer,
    SaveAnswerSerializer,
    StartRequestSerializer,
    StudentQuestionSerializer,
    TestInfoSerializer,
)

STUB = {501: OpenApiResponse(DetailSerializer, description="Ещё не реализовано")}
GONE = {410: OpenApiResponse(DetailSerializer, description="Тест закрыт")}


class TestClosed(ValidationError):
    status_code = status.HTTP_410_GONE
    default_detail = "Тест закрыт. Ссылка больше не действует."


# ============================ Студент ============================

class StudentAPIView(APIView):
    """База для страницы студента: без авторизации, доступ по коду ссылки, с лимитом запросов."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "student"

    def get_test(self, code: str) -> Test:
        test = (Test.objects.select_related("group__university", "subject")
                .filter(link_code=code).first())
        if test is None or test.status == Test.Status.DRAFT:
            raise NotFound("Тест не найден.")
        if test.status == Test.Status.CLOSED:
            raise TestClosed()
        return test


class TestInfoView(StudentAPIView):
    @extend_schema(responses={200: TestInfoSerializer, **GONE}, tags=["student"])
    def get(self, request, code):
        """Страница входа: вуз, предмет, группа, правила и список группы для выбора себя."""
        test = self.get_test(code)
        taken = set(test.attempts.filter(is_annulled=False).values_list("student_id", flat=True))
        return Response({
            "university": test.group.university.name,
            "subject": test.subject.name if test.subject else "",
            "group": test.group.name,
            "questions_count": test.questions_count,
            "duration_minutes": test.duration_minutes,
            "blur_limit": test.blur_limit,
            "students": [
                {"id": s.id, "full_name": s.full_name, "taken": s.id in taken}
                for s in test.group.students.all()
            ],
        })


class StartView(StudentAPIView):
    @extend_schema(request=StartRequestSerializer,
                   responses={201: AttemptStateSerializer, **GONE, **STUB}, tags=["student"])
    def post(self, request, code):
        """Начать тест: создаёт попытку, ставит cookie устройства, запускает серверный таймер."""
        self.get_test(code)
        return not_implemented("старт попытки (apps.attempts.services.start_attempt)")


class StateView(StudentAPIView):
    @extend_schema(responses={200: AttemptStateSerializer, **GONE, **STUB}, tags=["student"])
    def get(self, request, code):
        """Состояние попытки (для восстановления после перезагрузки страницы)."""
        self.get_test(code)
        return not_implemented("состояние попытки")


class QuestionView(StudentAPIView):
    @extend_schema(responses={200: StudentQuestionSerializer, **GONE, **STUB}, tags=["student"])
    def get(self, request, code, position):
        """Вопрос № position (с 1) в порядке этого студента. Без правильных ответов."""
        self.get_test(code)
        return not_implemented("выдача вопроса")


class AnswerView(StudentAPIView):
    @extend_schema(request=SaveAnswerSerializer,
                   responses={204: None, **GONE, **STUB}, tags=["student"])
    def put(self, request, code, position):
        """Автосохранение ответа на вопрос № position."""
        self.get_test(code)
        return not_implemented("сохранение ответа")


class BlurView(StudentAPIView):
    @extend_schema(request=None, responses={200: BlurResponseSerializer, **GONE, **STUB},
                   tags=["student"])
    def post(self, request, code):
        """Студент свернул страницу. Ответ: warn — показать предупреждение, finished — тест завершён."""
        self.get_test(code)
        return not_implemented("учёт сворачиваний")


class FinishView(StudentAPIView):
    @extend_schema(request=None, responses={200: FinishResponseSerializer, **GONE, **STUB},
                   tags=["student"])
    def post(self, request, code):
        """Завершить тест: итог «18 из 25, 72 балла» (правильные ответы не показываются)."""
        self.get_test(code)
        return not_implemented("завершение попытки")


# ========================= Преподаватель =========================

class AttemptViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AttemptSerializer

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Attempt.objects.none()
        qs = Attempt.objects.filter(test__teacher=self.request.user).select_related("student")
        if test := self.request.query_params.get("test"):
            qs = qs.filter(test_id=test)
        return qs

    @extend_schema(request=None, responses=AttemptSerializer)
    @action(detail=True, methods=["post"], url_path="allow-retake")
    def allow_retake(self, request, pk=None):
        """Разрешить пересдачу: попытка аннулируется, ФИО снова доступно для выбора."""
        attempt = self.get_object()
        if attempt.test.status != Test.Status.RUNNING:
            raise ValidationError("Пересдача возможна только пока тест идёт.")
        attempt.is_annulled = True
        attempt.save(update_fields=["is_annulled"])
        return Response(self.get_serializer(attempt).data)


class AnswerViewSet(mixins.UpdateModelMixin, viewsets.GenericViewSet):
    serializer_class = AnswerVerdictSerializer
    http_method_names = ["patch"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Answer.objects.none()
        return Answer.objects.filter(attempt__test__teacher=self.request.user)

    @extend_schema(responses={200: AnswerVerdictSerializer, **STUB})
    def partial_update(self, request, *args, **kwargs):
        """Ручная оценка открытого ответа «верно / неверно» → пересчёт балла попытки."""
        get_object_or_404(self.get_queryset(), pk=kwargs["pk"])
        return not_implemented("ручная оценка + пересчёт (apps.grading)")
