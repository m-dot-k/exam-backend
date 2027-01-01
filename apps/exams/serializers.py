"""Сериализаторы кабинета преподавателя.

ВАЖНО: эти сериализаторы содержат правильные ответы и предназначены ТОЛЬКО для преподавателя.
Для студента — apps/attempts/serializers.py.
"""
from django.db import transaction
from rest_framework import serializers

from .models import OpenKey, Option, Question, Test, Ticket, TicketTemplate


class TicketTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = TicketTemplate
        fields = "__all__"


class OptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Option
        fields = ["id", "letter", "text", "is_correct"]


class OpenKeySerializer(serializers.ModelSerializer):
    threshold = serializers.IntegerField(min_value=1, max_value=100, required=False, allow_null=True)
    accepted = serializers.ListField(child=serializers.CharField(), required=False)
    keyword_groups = serializers.ListField(
        child=serializers.ListField(child=serializers.CharField(), allow_empty=False), required=False)

    class Meta:
        model = OpenKey
        fields = ["reference", "accepted", "keyword_groups", "threshold"]


class QuestionSerializer(serializers.ModelSerializer):
    options = OptionSerializer(many=True, required=False)
    open_key = OpenKeySerializer(required=False, allow_null=True)
    ticket_number = serializers.IntegerField(source="ticket.number", read_only=True, default=None)
    # null — убрать картинку
    image = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Question
        fields = ["id", "test", "ticket", "ticket_number", "number", "text", "image", "type",
                  "points", "options", "open_key"]
        read_only_fields = ["test"]

    def validate(self, attrs):
        qtype = attrs.get("type") or getattr(self.instance, "type", None)
        options = attrs.get("options")
        if options is not None and qtype != Question.Type.OPEN:
            correct = sum(o.get("is_correct", False) for o in options)
            if correct == 0:
                raise serializers.ValidationError({"options": "Нет правильного варианта."})
            if qtype == Question.Type.SINGLE and correct > 1:
                raise serializers.ValidationError(
                    {"options": "У вопроса с одним вариантом отмечено несколько правильных."}
                )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        options = validated_data.pop("options", [])
        open_key = validated_data.pop("open_key", None)
        question = Question.objects.create(**validated_data)
        self._save_nested(question, options, open_key)
        return question

    @transaction.atomic
    def update(self, instance, validated_data):
        options = validated_data.pop("options", None)
        open_key = validated_data.pop("open_key", None)
        if "image" in validated_data and validated_data["image"] is None:
            validated_data["image"] = ""
        instance = super().update(instance, validated_data)
        self._save_nested(instance, options, open_key)
        return instance

    @staticmethod
    def _save_nested(question, options, open_key):
        # Варианты при правке заменяются целиком: так проще и для frontend, и для парсера.
        if options is not None:
            question.options.all().delete()
            Option.objects.bulk_create(Option(question=question, **o) for o in options)
        if open_key is not None:
            OpenKey.objects.update_or_create(question=question, defaults=open_key)


class TestSerializer(serializers.ModelSerializer):
    questions_total = serializers.IntegerField(source="questions.count", read_only=True)
    tickets_total = serializers.IntegerField(source="tickets.count", read_only=True)

    class Meta:
        model = Test
        fields = [
            "id", "subject", "group", "template",
            "questions_count", "duration_minutes", "shuffle", "points_per_question", "max_score",
            "blur_limit", "ip_policy",
            "status", "wizard_step", "link_code", "exam_date",
            "created_at", "launched_at", "closed_at",
            "questions_total", "tickets_total",
        ]
        read_only_fields = ["status", "link_code", "created_at", "launched_at", "closed_at"]

    def validate_subject(self, subject):
        if subject and subject.teacher_id != self.context["request"].user.id:
            raise serializers.ValidationError("Чужой предмет.")
        return subject

    def validate(self, attrs):
        if self.instance and self.instance.status != Test.Status.DRAFT:
            raise serializers.ValidationError("Запущенный или закрытый тест менять нельзя. "
                                              "Сделайте копию.")
        return attrs


class TicketSerializer(serializers.ModelSerializer):
    class Meta:
        model = Ticket
        fields = ["id", "number"]


# --- Запросы / ответы действий ---

class DocxUploadSerializer(serializers.Serializer):
    replace = serializers.BooleanField(default=False)
    file = serializers.FileField()


class ParseReportSerializer(serializers.Serializer):
    tickets = serializers.IntegerField()
    questions = serializers.IntegerField()
    with_images = serializers.IntegerField()
    open_questions = serializers.IntegerField()
    errors = serializers.ListField(child=serializers.DictField())


class LaunchResponseSerializer(serializers.Serializer):
    link = serializers.URLField()
    link_code = serializers.CharField()
    qr_png_base64 = serializers.CharField()


class CopyRequestSerializer(serializers.Serializer):
    group = serializers.IntegerField(required=False, help_text="Группа для копии; по умолчанию та же")


class MonitorRowSerializer(serializers.Serializer):
    student_id = serializers.IntegerField()
    full_name = serializers.CharField()
    status = serializers.CharField(help_text="not_started | in_progress | finished | "
                                             "finished_blur | finished_timeout | closed")
    attempt_id = serializers.IntegerField(allow_null=True)
    blur_count = serializers.IntegerField()
    answered = serializers.IntegerField()
    ip_conflict = serializers.BooleanField()
