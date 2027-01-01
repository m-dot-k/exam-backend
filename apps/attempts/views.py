import re

from django.conf import settings
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import BaseThrottle, SimpleRateThrottle
from rest_framework.views import APIView

from apps.exams.models import Test
from apps.utils import DetailSerializer

from . import services
from .models import Answer, Attempt
from .serializers import (
    AnswerVerdictSerializer,
    AttemptErrorSerializer,
    AttemptSerializer,
    AttemptStateSerializer,
    BlurResponseSerializer,
    FinishResponseSerializer,
    SaveAnswerSerializer,
    StartRequestSerializer,
    StartResponseSerializer,
    StudentQuestionSerializer,
    TestInfoSerializer,
)

GONE = {410: OpenApiResponse(DetailSerializer, description="Тест закрыт")}
ERR = {
    401: OpenApiResponse(AttemptErrorSerializer, description="Нет / неверный X-Attempt-Token"),
    409: OpenApiResponse(AttemptErrorSerializer, description="Тест уже завершён"),
}
TOKEN_HEADER = OpenApiParameter("X-Attempt-Token", location=OpenApiParameter.HEADER,
                                required=True, description="Токен из ответа /start/")

DEVICE_COOKIE = "exam_device"
DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365


# Мобильное приложение присылает метку устройства заголовком: cookie оно не отправляет.
DEVICE_HEADER = "X-Device-Id"
DEVICE_ID_RE = re.compile(r"[A-Za-z0-9_-]{16,64}")


def device_token(request) -> str | None:
    """Метка устройства: заголовок приложения, иначе cookie сайта."""
    header = request.headers.get(DEVICE_HEADER, "")
    if DEVICE_ID_RE.fullmatch(header):
        return header
    return request.COOKIES.get(DEVICE_COOKIE)


class TestClosed(ValidationError):
    status_code = status.HTTP_410_GONE
    default_detail = "Тест закрыт. Ссылка больше не действует."


def client_ip(request) -> str | None:
    # Учитывает NUM_PROXIES из настроек DRF (X-Forwarded-For за Nginx).
    return BaseThrottle().get_ident(request) or None


class StudentThrottle(SimpleRateThrottle):
    """Лимит запросов на студента, а не на IP: у мобильного оператора многие студенты
    сидят за одним IP, и общий лимит на IP заблокировал бы всю группу."""

    scope = "student"

    def get_cache_key(self, request, view):
        ident = (request.headers.get("X-Attempt-Token")
                 or device_token(request)
                 or self.get_ident(request))
        return self.cache_format % {"scope": self.scope, "ident": ident}


# ============================ Студент ============================

class StudentAPIView(APIView):
    """База для страницы студента: без авторизации, доступ по коду ссылки, с лимитом запросов."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [StudentThrottle]

    def get_test(self, code: str) -> Test:
        test = (Test.objects.select_related("group__university", "subject")
                .filter(link_code=code).first())
        if test is None or test.status == Test.Status.DRAFT:
            raise NotFound("Тест не найден.")
        if test.status == Test.Status.CLOSED:
            raise TestClosed()
        return test

    def get_attempt(self, code: str) -> Attempt:
        test = self.get_test(code)
        return services.get_attempt(test, self.request.headers.get("X-Attempt-Token"))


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
    @extend_schema(
        request=StartRequestSerializer,
        responses={
            201: StartResponseSerializer,
            200: OpenApiResponse(StartResponseSerializer,
                                 description="Продолжение уже начатой попытки с этого телефона"),
            403: OpenApiResponse(AttemptErrorSerializer, description="device_used | ip_used"),
            409: OpenApiResponse(AttemptErrorSerializer, description="already_started"),
            **GONE,
        },
        tags=["student"],
    )
    def post(self, request, code):
        """Начать тест: создаёт попытку, ставит cookie устройства, запускает серверный таймер.

        Повторный вызов тем же студентом с того же телефона возвращает его же попытку (200)."""
        test = self.get_test(code)
        body = StartRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)

        device = device_token(request) or services.new_device_token()
        attempt, created = services.start_attempt(
            test, body.validated_data["student_id"], client_ip(request), device
        )
        data = {**services.state(attempt), "attempt_token": attempt.token}
        response = Response(data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)
        response.set_cookie(DEVICE_COOKIE, device, max_age=DEVICE_COOKIE_MAX_AGE,
                            httponly=True, samesite="Lax", secure=not settings.DEBUG)
        return response


class StateView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER],
                   responses={200: AttemptStateSerializer, **ERR, **GONE}, tags=["student"])
    def get(self, request, code):
        """Состояние попытки: остаток времени и отвеченные вопросы (для перезагрузки страницы)."""
        return Response(services.state(self.get_attempt(code)))


class QuestionView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER],
                   responses={200: StudentQuestionSerializer, **ERR, **GONE}, tags=["student"])
    def get(self, request, code, position):
        """Вопрос № position (с 1) в порядке этого студента. Без правильных ответов."""
        attempt = self.get_attempt(code)
        return Response(services.question_payload(attempt, position, request))


class AnswerView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER], request=SaveAnswerSerializer,
                   responses={200: AttemptStateSerializer, **ERR, **GONE}, tags=["student"])
    def put(self, request, code, position):
        """Автосохранение ответа на вопрос № position. Пустой ответ снимает отметку «отвечен».

        option_ids — для вопросов с выбором, text — для открытых."""
        attempt = self.get_attempt(code)
        body = SaveAnswerSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        services.save_answer(attempt, position, body.validated_data.get("option_ids"),
                             body.validated_data.get("text"))
        return Response(services.state(attempt))


class BlurView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER], request=None,
                   responses={200: BlurResponseSerializer, **ERR, **GONE}, tags=["student"])
    def post(self, request, code):
        """Студент свернул страницу. warn — показать предупреждение, finished — тест завершён.

        Повторы в течение 3 секунд считаются одним сворачиванием."""
        attempt = self.get_attempt(code)
        return Response(services.register_blur(attempt))


class FinishView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER], request=None,
                   responses={200: FinishResponseSerializer, **ERR, **GONE}, tags=["student"])
    def post(self, request, code):
        """Завершить тест (кнопка «Завершить тест»)."""
        attempt = services.finish(self.get_attempt(code))
        return Response(services.result(attempt))


class ResultView(StudentAPIView):
    @extend_schema(parameters=[TOKEN_HEADER],
                   responses={200: FinishResponseSerializer, **ERR, **GONE}, tags=["student"])
    def get(self, request, code):
        """Итог уже завершённой попытки (после автозавершения по времени или сворачиванию)."""
        attempt = self.get_attempt(code)
        if attempt.status == Attempt.Status.IN_PROGRESS:
            raise services.AttemptError("Тест ещё не завершён.", "attempt_in_progress")
        return Response(services.result(attempt))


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

    @extend_schema(responses={200: AnswerVerdictSerializer})
    def partial_update(self, request, *args, **kwargs):
        from django.db import transaction
        from apps.grading.services import grade_attempt

        answer = get_object_or_404(self.get_queryset(), pk=kwargs["pk"], question__type="open")
        with transaction.atomic():
            attempt = get_object_or_404(Attempt.objects.select_for_update(),
                                        pk=answer.attempt_id, is_annulled=False,
                                        finished_at__isnull=False)
            body = self.get_serializer(answer, data=request.data)
            body.is_valid(raise_exception=True)
            body.save(manually_set=True)
            grade_attempt(attempt)
        return Response(body.data)
