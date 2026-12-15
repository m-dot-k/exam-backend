"""Сериализаторы.

Секция «Студент» уходит на телефон студента: в ней НИКОГДА не должно быть
is_correct, ключей открытых ответов и прочих правильных ответов (§10.1). Это проверяет тест
apps/attempts/tests.py::StudentSerializersDoNotLeakAnswers.
"""
from rest_framework import serializers

from apps.exams.models import Option, Question

from .models import Answer, Attempt

# ---------------------------- Студент ----------------------------


class PublicStudentSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()
    taken = serializers.BooleanField(help_text="Уже начал тест — выбрать нельзя")


class TestInfoSerializer(serializers.Serializer):
    university = serializers.CharField()
    subject = serializers.CharField()
    group = serializers.CharField()
    questions_count = serializers.IntegerField()
    duration_minutes = serializers.IntegerField()
    blur_limit = serializers.IntegerField()
    students = PublicStudentSerializer(many=True)


class StartRequestSerializer(serializers.Serializer):
    student_id = serializers.IntegerField()


class StudentOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Option
        fields = ["id", "letter", "text"]  # без is_correct!


class StudentQuestionSerializer(serializers.ModelSerializer):
    options = StudentOptionSerializer(many=True)  # во view — в порядке attempt.option_order
    position = serializers.IntegerField(help_text="Номер вопроса у студента, с 1")

    class Meta:
        model = Question
        fields = ["id", "position", "text", "image", "type", "options"]


class AttemptStateSerializer(serializers.Serializer):
    status = serializers.CharField()
    seconds_left = serializers.IntegerField(help_text="Считается на сервере")
    total = serializers.IntegerField()
    answered_positions = serializers.ListField(child=serializers.IntegerField())
    blur_count = serializers.IntegerField()
    blur_limit = serializers.IntegerField()


class SaveAnswerSerializer(serializers.Serializer):
    option_ids = serializers.ListField(child=serializers.IntegerField(), required=False)
    text = serializers.CharField(required=False, allow_blank=True)


class BlurResponseSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["warn", "finished"])
    blur_count = serializers.IntegerField()


class FinishResponseSerializer(serializers.Serializer):
    correct_count = serializers.IntegerField()
    total = serializers.IntegerField()
    score = serializers.DecimalField(max_digits=7, decimal_places=2)
    preliminary = serializers.BooleanField(help_text="Есть спорные — часть проверит преподаватель")


STUDENT_SERIALIZERS = [
    TestInfoSerializer, StudentQuestionSerializer, StudentOptionSerializer,
    AttemptStateSerializer, BlurResponseSerializer, FinishResponseSerializer,
]

# -------------------------- Преподаватель --------------------------


class AttemptSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.full_name", read_only=True)

    class Meta:
        model = Attempt
        fields = ["id", "test", "student", "student_name", "ip", "started_at", "deadline",
                  "finished_at", "status", "blur_count", "correct_count", "score",
                  "ip_conflict", "has_disputed", "is_annulled"]
        read_only_fields = fields


class AnswerVerdictSerializer(serializers.ModelSerializer):
    """Ручная оценка открытого ответа преподавателем."""

    verdict = serializers.ChoiceField(choices=[Answer.Verdict.CORRECT, Answer.Verdict.WRONG])

    class Meta:
        model = Answer
        fields = ["id", "verdict"]
