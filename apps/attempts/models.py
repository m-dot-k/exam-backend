"""Попытка студента и его ответы."""
import secrets

from django.db import models
from django.db.models import Q

from apps.catalog.models import Student
from apps.exams.models import Option, Question, Test


def generate_attempt_token():
    return secrets.token_urlsafe(24)


class Attempt(models.Model):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "проходит"
        FINISHED = "finished", "завершил"
        FINISHED_BLUR = "finished_blur", "завершён за сворачивание"
        FINISHED_TIMEOUT = "finished_timeout", "время вышло"
        CLOSED_BY_TEACHER = "closed", "закрыт преподавателем"

    test = models.ForeignKey(Test, on_delete=models.CASCADE, related_name="attempts")
    student = models.ForeignKey(Student, on_delete=models.PROTECT, related_name="attempts")

    # Секрет попытки: выдаётся при старте, frontend шлёт его в заголовке X-Attempt-Token.
    token = models.CharField(max_length=64, unique=True, default=generate_attempt_token)
    ip = models.GenericIPAddressField(null=True, blank=True)
    device_token = models.CharField("метка устройства (cookie)", max_length=64, db_index=True)

    started_at = models.DateTimeField(auto_now_add=True)
    deadline = models.DateTimeField("сервер не принимает ответы после этого времени")
    finished_at = models.DateTimeField(null=True, blank=True)

    status = models.CharField(max_length=16, choices=Status.choices, default=Status.IN_PROGRESS)
    blur_count = models.PositiveSmallIntegerField(default=0)
    # Одно сворачивание браузер может прислать несколькими событиями — повторы в течение
    # нескольких секунд не считаем (см. services.BLUR_DEBOUNCE_SECONDS).
    last_blur_at = models.DateTimeField(null=True, blank=True)

    # Набор и порядок генерируются один раз при старте, чтобы не меняться после перезагрузки.
    question_order = models.JSONField(default=list)  # [question_id, ...]
    option_order = models.JSONField(default=dict)  # {"question_id": [option_id, ...]}

    correct_count = models.PositiveIntegerField(default=0)
    score = models.DecimalField(max_digits=7, decimal_places=2, default=0)

    # Отметки для отчёта
    ip_conflict = models.BooleanField("совпадение IP", default=False)
    has_disputed = models.BooleanField("есть спорные ответы", default=False)

    # Преподаватель разрешил пересдачу → эта попытка аннулируется, студент может начать заново.
    is_annulled = models.BooleanField(default=False)

    class Meta:
        ordering = ["started_at"]
        constraints = [
            # Засчитывается только одна (неаннулированная) попытка студента на тест.
            models.UniqueConstraint(
                fields=["test", "student"],
                condition=Q(is_annulled=False),
                name="one_active_attempt_per_student",
            ),
        ]
        verbose_name = "попытка"
        verbose_name_plural = "попытки"

    def __str__(self):
        return f"{self.student} — {self.test}"


class Answer(models.Model):
    class Verdict(models.TextChoices):
        PENDING = "pending", "не проверен"
        CORRECT = "correct", "верно"
        WRONG = "wrong", "неверно"
        DISPUTED = "disputed", "спорно"

    attempt = models.ForeignKey(Attempt, on_delete=models.CASCADE, related_name="answers")
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="answers")
    selected_options = models.ManyToManyField(Option, blank=True)
    text = models.TextField(blank=True)

    match_percent = models.PositiveSmallIntegerField("% совпадения ключей", null=True, blank=True)
    verdict = models.CharField(max_length=8, choices=Verdict.choices, default=Verdict.PENDING)
    points = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    manually_set = models.BooleanField("исправлено преподавателем", default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("attempt", "question")]
        verbose_name = "ответ студента"
        verbose_name_plural = "ответы студентов"
