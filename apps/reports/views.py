"""Отчёты, архив результатов, Excel, печать билетов (§7). ЗАГЛУШКИ — этап «Отчёты и печать».

Библиотеки: openpyxl (Excel), docxtpl (билет по шаблону вуза), LibreOffice headless (PDF).
"""
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework import serializers
from rest_framework.views import APIView

from apps.exams.models import Test
from apps.utils import DetailSerializer, not_implemented

STUB = {501: OpenApiResponse(DetailSerializer, description="Ещё не реализовано")}


class ReportRowSerializer(serializers.Serializer):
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


class TestReportView(APIView):
    @extend_schema(responses={200: ReportSerializer, **STUB}, tags=["reports"])
    def get(self, request, pk):
        """Отчёт по тесту: шапка, таблица (сортирует frontend), данные для графиков."""
        teacher_test(request, pk)
        return not_implemented("отчёт по тесту")


class TestReportXlsxView(APIView):
    @extend_schema(responses={(200, "application/vnd.openxmlformats-officedocument."
                                     "spreadsheetml.sheet"): bytes, **STUB}, tags=["reports"])
    def get(self, request, pk):
        """Экспорт таблицы результатов в .xlsx."""
        teacher_test(request, pk)
        return not_implemented("экспорт в Excel")


class TicketsPrintView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter("fmt", enum=["docx", "pdf"], default="docx")],
        responses={(200, "application/octet-stream"): bytes, **STUB}, tags=["reports"],
    )
    def get(self, request, pk):
        """Билеты теста с шапкой вуза (шаблон теста), «УТВЕРЖДАЮ» по флагу, 1–2 билета на лист."""
        teacher_test(request, pk)
        return not_implemented("печать билетов")


class ResultsArchiveView(APIView):
    @extend_schema(
        parameters=[OpenApiParameter(p) for p in
                    ("academic_year", "semester", "university", "subject", "group")],
        responses={200: ReportSerializer(many=True), **STUB}, tags=["reports"],
    )
    def get(self, request):
        """Архив закрытых тестов с фильтрами."""
        return not_implemented("архив результатов")
