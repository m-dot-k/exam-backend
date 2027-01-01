from django.db.models import Count
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.attempts import services as attempts_services
from apps.catalog.models import Group

from . import services
from .models import Question, Test, TicketTemplate
from .serializers import (
    CopyRequestSerializer,
    DocxUploadSerializer,
    LaunchResponseSerializer,
    MonitorRowSerializer,
    ParseReportSerializer,
    QuestionSerializer,
    TestSerializer,
    TicketTemplateSerializer,
)



class TicketTemplateViewSet(viewsets.ModelViewSet):
    serializer_class = TicketTemplateSerializer

    def get_queryset(self):
        qs = TicketTemplate.objects.all()
        if university := self.request.query_params.get("university"):
            qs = qs.filter(university_id=university)
        return qs


class TestViewSet(viewsets.ModelViewSet):
    """Тесты преподавателя. Мастер создания сохраняет черновик по шагам через PATCH."""

    serializer_class = TestSerializer

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Test.objects.none()
        qs = Test.objects.filter(teacher=self.request.user).select_related("subject", "group")
        if status_ := self.request.query_params.get("status"):
            qs = qs.filter(status=status_)
        return qs

    def perform_create(self, serializer):
        serializer.save(teacher=self.request.user)

    def perform_destroy(self, instance):
        if instance.status == Test.Status.RUNNING:
            raise ValidationError("Сначала закройте тест.")
        instance.delete()

    # --- Билеты из Word ---

    @extend_schema(responses={(200, "application/vnd.openxmlformats-officedocument."
                                     "wordprocessingml.document"): bytes})
    @action(detail=False, methods=["get"], url_path="sample-docx")
    def sample_docx(self, request):
        """Скачать образец Word-файла с билетами."""
        from django.http import HttpResponse
        from .imports import sample
        return HttpResponse(sample(), content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                            headers={"Content-Disposition": 'attachment; filename="sample.docx"'})

    @extend_schema(request=DocxUploadSerializer, responses={200: ParseReportSerializer})
    @action(detail=True, methods=["post"], url_path="upload-docx", parser_classes=[MultiPartParser])
    def upload_docx(self, request, pk=None):
        """Загрузить билеты (.docx): разбор → вопросы теста + отчёт об ошибках."""
        from .imports import import_questions
        test = self.get_object()
        body = DocxUploadSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        return Response(import_questions(test, **body.validated_data))

    # --- Жизненный цикл ---

    @extend_schema(request=None, responses=LaunchResponseSerializer)
    @action(detail=True, methods=["post"])
    def launch(self, request, pk=None):
        """Запустить тест: создаёт ссылку и QR-код."""
        test = services.launch_test(self.get_object())
        link = services.student_link(test)
        return Response({"link": link, "link_code": test.link_code,
                         "qr_png_base64": services.qr_png_base64(link)})

    @extend_schema(request=None, responses=LaunchResponseSerializer)
    @action(detail=True, methods=["get"])
    def link(self, request, pk=None):
        """Ссылка и QR уже запущенного теста (например, чтобы снова показать на проекторе)."""
        test = self.get_object()
        if not test.link_code:
            raise ValidationError("Тест ещё не запущен.")
        link = services.student_link(test)
        return Response({"link": link, "link_code": test.link_code,
                         "qr_png_base64": services.qr_png_base64(link)})

    @extend_schema(request=None, responses=TestSerializer)
    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        """Закрыть тест: ссылка больше не открывается, отчёт попадает в архив."""
        test = services.close_test(self.get_object())
        return Response(self.get_serializer(test).data)

    @extend_schema(request=CopyRequestSerializer, responses={201: TestSerializer})
    @action(detail=True, methods=["post"])
    def copy(self, request, pk=None):
        """Копия теста (с вопросами) для другой группы или повторного запуска."""
        body = CopyRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        group = None
        if group_id := body.validated_data.get("group"):
            group = get_object_or_404(Group, pk=group_id)
        new = services.copy_test(self.get_object(), group=group)
        return Response(self.get_serializer(new).data, status=status.HTTP_201_CREATED)

    @extend_schema(responses=MonitorRowSerializer(many=True))
    @action(detail=True, methods=["get"])
    def monitor(self, request, pk=None):
        """Наблюдение: список группы со статусами. Frontend опрашивает раз в 3–5 секунд."""
        test = self.get_object()
        if not test.group_id:
            return Response([])
        attempts_services.expire_overdue(test)
        attempts = {
            a.student_id: a
            for a in test.attempts.filter(is_annulled=False).annotate(answered=Count("answers"))
        }
        rows = []
        for student in test.group.students.all():
            a = attempts.get(student.id)
            rows.append({
                "student_id": student.id,
                "full_name": student.full_name,
                "status": a.status if a else "not_started",
                "attempt_id": a.id if a else None,
                "blur_count": a.blur_count if a else 0,
                "answered": a.answered if a else 0,
                "ip_conflict": a.ip_conflict if a else False,
            })
        return Response(rows)


class QuestionViewSet(viewsets.ModelViewSet):
    """Вопросы теста: просмотр и правка после разбора Word (без перезагрузки файла)."""

    serializer_class = QuestionSerializer

    def get_test(self) -> Test:
        return get_object_or_404(Test, pk=self.kwargs["test_pk"], teacher=self.request.user)

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Question.objects.none()
        return (Question.objects.filter(test=self.get_test())
                .select_related("ticket", "open_key").prefetch_related("options"))

    def _ensure_draft(self, test):
        if test.status != Test.Status.DRAFT:
            raise ValidationError("Вопросы можно менять только у черновика.")

    def _ensure_free_number(self, test, serializer):
        """Номер вопроса в тесте уникален: без проверки повтор даёт ошибку 500 из базы."""
        number = serializer.validated_data.get("number")
        taken = Question.objects.filter(test=test, number=number)
        if serializer.instance:
            taken = taken.exclude(pk=serializer.instance.pk)
        if number is not None and taken.exists():
            raise ValidationError({"number": f"Вопрос с номером {number} уже есть."})

    def perform_create(self, serializer):
        test = self.get_test()
        self._ensure_draft(test)
        self._ensure_free_number(test, serializer)
        serializer.save(test=test)

    def perform_update(self, serializer):
        self._ensure_draft(serializer.instance.test)
        self._ensure_free_number(serializer.instance.test, serializer)
        serializer.save()

    def perform_destroy(self, instance):
        self._ensure_draft(instance.test)
        instance.delete()
