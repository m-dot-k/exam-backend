from drf_spectacular.utils import extend_schema
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import Direction, Group, Student, Subject, University
from .serializers import (
    DirectionSerializer,
    GroupSerializer,
    StudentSerializer,
    StudentsBulkSerializer,
    SubjectSerializer,
    UniversitySerializer,
)


class UniversityViewSet(viewsets.ModelViewSet):
    queryset = University.objects.all()
    serializer_class = UniversitySerializer


class DirectionViewSet(viewsets.ModelViewSet):
    serializer_class = DirectionSerializer

    def get_queryset(self):
        qs = Direction.objects.all()
        if university := self.request.query_params.get("university"):
            qs = qs.filter(university_id=university)
        return qs


class SubjectViewSet(viewsets.ModelViewSet):
    """Предметы принадлежат преподавателю: каждый видит только свои."""

    serializer_class = SubjectSerializer

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Subject.objects.none()
        return Subject.objects.filter(teacher=self.request.user)

    def perform_create(self, serializer):
        serializer.save(teacher=self.request.user)


class GroupViewSet(viewsets.ModelViewSet):
    serializer_class = GroupSerializer

    def get_queryset(self):
        qs = Group.objects.all()
        for param in ("university", "direction"):
            if value := self.request.query_params.get(param):
                qs = qs.filter(**{f"{param}_id": value})
        if year := self.request.query_params.get("academic_year"):
            qs = qs.filter(academic_year=year)
        return qs

    @extend_schema(responses=StudentSerializer(many=True))
    @action(detail=True, methods=["get"])
    def students(self, request, pk=None):
        group = self.get_object()
        return Response(StudentSerializer(group.students.all(), many=True).data)

    @extend_schema(request=StudentsBulkSerializer, responses=StudentSerializer(many=True))
    @students.mapping.post
    def add_students(self, request, pk=None):
        """Добавить студентов списком (ФИО столбиком). Уже существующие пропускаются."""
        group = self.get_object()
        serializer = StudentsBulkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        existing = set(group.students.values_list("full_name", flat=True))
        Student.objects.bulk_create(
            [Student(group=group, full_name=n) for n in serializer.validated_data["text"]
             if n not in existing]
        )
        return Response(
            StudentSerializer(group.students.all(), many=True).data, status=status.HTTP_201_CREATED
        )


class StudentViewSet(viewsets.ModelViewSet):
    serializer_class = StudentSerializer

    def get_queryset(self):
        qs = Student.objects.all()
        if group := self.request.query_params.get("group"):
            qs = qs.filter(group_id=group)
        return qs
