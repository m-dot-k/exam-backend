from django.http import HttpResponse
from django.db.models.functions import Coalesce, TruncDate
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from .printing import tickets
from .services import report, spreadsheet

from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.views import APIView

from apps.exams.models import Test



class ReportRowSerializer(serializers.Serializer):
    grade = serializers.CharField(required=False)
    answers = serializers.ListField(child=serializers.DictField(), required=False)
    attempt_id = serializers.IntegerField(allow_null=True)
    student_id = serializers.IntegerField()
    full_name = serializers.CharField()
    correct_count = serializers.IntegerField()
    score = serializers.DecimalField(max_digits=7, decimal_places=2)
    duration_seconds = serializers.IntegerField(allow_null=True)
    blur_count = serializers.IntegerField()
    status = serializers.CharField(help_text="finished | finished_blur | no_show | ...")
    has_disputed = serializers.BooleanField()
    ip_conflict = serializers.BooleanField()


class ReportSerializer(serializers.Serializer):
    test_id = serializers.IntegerField()
    university = serializers.CharField()
    subject = serializers.CharField()
    group = serializers.CharField()
    date = serializers.DateField(allow_null=True)
    average_score = serializers.DecimalField(max_digits=7, decimal_places=2)
    passed = serializers.IntegerField()
    total = serializers.IntegerField()
    grade_distribution = serializers.DictField(child=serializers.IntegerField(),
                                               help_text="excellent / good / satisfactory / fail")
    rows = ReportRowSerializer(many=True)


def teacher_test(request, pk) -> Test:
    return get_object_or_404(Test, pk=pk, teacher=request.user)


SORT = OpenApiParameter("sort", enum=["score", "name", "time"], default="score")


class TestReportView(APIView):
    @extend_schema(parameters=[SORT], responses={200: ReportSerializer}, tags=["reports"])
    def get(self, request, pk):
        """Отчёт по тесту: шапка, таблица (сортирует frontend), данные для графиков."""
        return Response(report(teacher_test(request, pk), request.query_params.get("sort", "score")))


class TestReportXlsxView(APIView):
    @extend_schema(parameters=[SORT], responses={(200, "application/vnd.openxmlformats-officedocument."
                                     "spreadsheetml.sheet"): bytes}, tags=["reports"])
    def get(self, request, pk):
        """Экспорт таблицы результатов в .xlsx."""
        data = report(teacher_test(request, pk), request.query_params.get("sort", "score"), False)
        return HttpResponse(spreadsheet(data),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="results-{pk}.xlsx"'})


class TicketsPrintView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter("fmt", enum=["docx", "pdf"], default="docx")],
        responses={(200, "application/octet-stream"): bytes}, tags=["reports"],
    )
    def get(self, request, pk):
        """Билеты теста с шапкой вуза (шаблон теста), «УТВЕРЖДАЮ» по флагу, 1–2 билета на лист."""
        fmt = request.query_params.get("fmt", "docx")
        content = tickets(teacher_test(request, pk), fmt)
        mime = "application/pdf" if fmt == "pdf" else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        return HttpResponse(content, content_type=mime,
            headers={"Content-Disposition": f'inline; filename="tickets-{pk}.{fmt}"'})


class ResultsArchiveView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter(p) for p in
                    ("academic_year", "semester", "university", "subject", "group")],
        responses={200: ReportSerializer(many=True)}, tags=["reports"],
    )
    def get(self, request):
        """Архив закрытых тестов с фильтрами."""
        tests = Test.objects.filter(teacher=request.user, status="closed", group__isnull=False)
        params = request.query_params
        for field in ("university", "subject", "group"):
            if value := params.get(field):
                if not value.isdecimal():
                    raise ValidationError({field: "Укажите числовой ID."})
                lookup = "group__university_id" if field == "university" else field+"_id"
                tests = tests.filter(**{lookup: int(value)})
        if year := params.get("academic_year"):
            tests = tests.filter(group__academic_year=year)
        if semester := params.get("semester"):
            if semester not in ("1", "2"):
                raise ValidationError("Семестр должен быть 1 или 2.")
            tests = tests.annotate(day=Coalesce("exam_date", TruncDate("closed_at")))
            tests = tests.filter(day__month__in=[9, 10, 11, 12, 1] if semester == "1" else range(2, 9))
        return Response([report(t, details=False) for t in tests.select_related("group__university", "subject", "teacher__settings")])
