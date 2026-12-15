"""Сериализаторы.

Секция «Студент» уходит на телефон студента: в ней НИКОГДА не должно быть
is_correct, ключей открытых ответов и прочих правильных ответов (§10.1). Это проверяет тест
apps/attempts/tests.py::StudentSerializersDoNotLeakAnswers.
"""
from rest_framework import serializers

from apps.exams.models import Question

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


class StudentOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    letter = serializers.CharField()
    text = serializers.CharField()
    # без is_correct!


class SavedAnswerSerializer(serializers.Serializer):
    option_ids = serializers.ListField(child=serializers.IntegerField())
    text = serializers.CharField(allow_blank=True)


class StudentQuestionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    position = serializers.IntegerField(help_text="Номер вопроса у студента, с 1")
    text = serializers.CharField()
    image = serializers.URLField(allow_null=True)
    type = serializers.ChoiceField(choices=Question.Type.choices)
    options = StudentOptionSerializer(many=True, help_text="Уже в порядке этого студента")
    answer = SavedAnswerSerializer(help_text="Сохранённый ответ (для восстановления)")


class AttemptStateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Attempt.Status.choices)
    student = serializers.CharField()
    seconds_left = serializers.IntegerField(help_text="Считается на сервере")
    total = serializers.IntegerField()
    answered_positions = serializers.ListField(child=serializers.IntegerField())
    blur_count = serializers.IntegerField()
    blur_limit = serializers.IntegerField(help_text="0 — без автозавершения")


class StartResponseSerializer(AttemptStateSerializer):
    attempt_token = serializers.CharField(
        help_text="Сохранить (localStorage) и слать в заголовке X-Attempt-Token"
    )


class SaveAnswerSerializer(serializers.Serializer):
    option_ids = serializers.ListField(child=serializers.IntegerField(), required=False)
    text = serializers.CharField(required=False, allow_blank=True)


class BlurResponseSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=["warn", "finished"])
    blur_count = serializers.IntegerField()


class FinishResponseSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Attempt.Status.choices)
    answered = serializers.IntegerField()
    total = serializers.IntegerField()
    graded = serializers.BooleanField(help_text="false — модуль проверки ещё не готов")
    correct_count = serializers.IntegerField(allow_null=True)
    score = serializers.DecimalField(max_digits=7, decimal_places=2, allow_null=True)
    preliminary = serializers.BooleanField(help_text="Есть спорные — часть проверит преподаватель")


class AttemptErrorSerializer(serializers.Serializer):
    detail = serializers.CharField()
    code = serializers.CharField(help_text="already_started | device_used | ip_used | "
                                           "attempt_finished | no_attempt | bad_answer | ...")


STUDENT_SERIALIZERS = [
    TestInfoSerializer, StudentQuestionSerializer, StudentOptionSerializer, SavedAnswerSerializer,
    AttemptStateSerializer, StartResponseSerializer, BlurResponseSerializer,
    FinishResponseSerializer,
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
