"""Тест, билеты, вопросы, варианты, ключи открытых ответов, шаблон печати."""
import secrets

from django.conf import settings
from django.db import models

from apps.catalog.models import Group, Subject, University


class TicketTemplate(models.Model):
    university = models.ForeignKey(University, on_delete=models.CASCADE, related_name="templates")
    name = models.CharField("название", max_length=128, default="Стандартный")
    show_approval = models.BooleanField("блок «УТВЕРЖДАЮ»", default=True)
    tickets_per_sheet = models.PositiveSmallIntegerField(
        "билетов на листе", choices=[(1, "1"), (2, "2")], default=1
    )

    class Meta:
        verbose_name = "шаблон билета"
        verbose_name_plural = "шаблоны билетов"

    def __str__(self):
        return f"{self.university} — {self.name}"


def generate_link_code():
    return secrets.token_urlsafe(8)


class Test(models.Model):
    class Status(models.TextChoices):
        DRAFT = "draft", "черновик"
        RUNNING = "running", "идёт"
        CLOSED = "closed", "закрыт"

    class IpPolicy(models.TextChoices):
        MARK = "mark", "помечать совпадение IP"
        BLOCK = "block", "блокировать повтор с того же IP"

    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="tests"
    )
    subject = models.ForeignKey(Subject, on_delete=models.PROTECT, null=True, blank=True)
    group = models.ForeignKey(Group, on_delete=models.PROTECT, null=True, blank=True)
    template = models.ForeignKey(TicketTemplate, on_delete=models.SET_NULL, null=True, blank=True)

    # Настройки (§3 «Настройки теста»)
    questions_count = models.PositiveIntegerField("вопросов студенту", default=25)
    duration_minutes = models.PositiveIntegerField("время, мин", default=40)
    shuffle = models.BooleanField("случайный порядок", default=True)
    points_per_question = models.DecimalField(max_digits=6, decimal_places=2, default=1)
    max_score = models.DecimalField(
        "макс. балл за тест", max_digits=6, decimal_places=2, null=True, blank=True,
        help_text="Если задан — баллы за вопрос пересчитываются пропорционально.",
    )
    blur_limit = models.PositiveSmallIntegerField(
        "на каком сворачивании завершать", default=2,
        help_text="2 = первое сворачивание — предупреждение, второе — автозавершение.",
    )
    ip_policy = models.CharField(max_length=8, choices=IpPolicy.choices, default=IpPolicy.MARK)

    # Состояние
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.DRAFT)
    wizard_step = models.PositiveSmallIntegerField("шаг мастера", default=1)
    link_code = models.CharField(max_length=32, unique=True, null=True, blank=True)
    exam_date = models.DateField("дата проведения", null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    launched_at = models.DateTimeField(null=True, blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "тест"
        verbose_name_plural = "тесты"

    def __str__(self):
        return f"{self.subject or 'Без предмета'} — {self.group or 'без группы'}"


class Ticket(models.Model):
    test = models.ForeignKey(Test, on_delete=models.CASCADE, related_name="tickets")
    number = models.PositiveIntegerField("номер")

    class Meta:
        ordering = ["number"]
        unique_together = [("test", "number")]
        verbose_name = "билет"
        verbose_name_plural = "билеты"

    def __str__(self):
        return f"Билет № {self.number}"


class Question(models.Model):
    class Type(models.TextChoices):
        SINGLE = "single", "один вариант"
        MULTIPLE = "multiple", "несколько вариантов"
        OPEN = "open", "открытый"

    # test дублирует ticket.test, чтобы быстро выбирать банк вопросов теста
    test = models.ForeignKey(Test, on_delete=models.CASCADE, related_name="questions")
    ticket = models.ForeignKey(
        Ticket, on_delete=models.SET_NULL, null=True, blank=True, related_name="questions"
    )
    number = models.PositiveIntegerField("номер (сквозной)")
    text = models.TextField("текст")
    image = models.ImageField("картинка", upload_to="questions/", blank=True)
    type = models.CharField(max_length=8, choices=Type.choices)
    points = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True,
                                 help_text="Пусто — берётся из настроек теста.")

    class Meta:
        ordering = ["number"]
        unique_together = [("test", "number")]
        verbose_name = "вопрос"
        verbose_name_plural = "вопросы"

    def __str__(self):
        return f"{self.number}. {self.text[:50]}"


class Option(models.Model):
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name="options")
    letter = models.CharField("буква", max_length=2)
    text = models.TextField("текст")
    is_correct = models.BooleanField("правильный", default=False)

    class Meta:
        ordering = ["letter"]
        unique_together = [("question", "letter")]
        verbose_name = "вариант ответа"
        verbose_name_plural = "варианты ответа"

    def __str__(self):
        return f"{self.letter}) {self.text[:40]}"


class OpenKey(models.Model):
    """Ключ открытого вопроса (§5–6).

    Короткий ответ:    accepted = ["маршрутизатор", "роутер", "router"], keyword_groups = []
    Развёрнутый ответ: reference = эталон, keyword_groups = [["данные","поля"], ["методы"], ...]
    """

    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name="open_key")
    reference = models.TextField("эталон", blank=True)
    accepted = models.JSONField("допустимые короткие ответы", default=list, blank=True)
    keyword_groups = models.JSONField("группы ключевых слов", default=list, blank=True)
    threshold = models.PositiveSmallIntegerField("порог, %", null=True, blank=True)

    class Meta:
        verbose_name = "ключ открытого ответа"
        verbose_name_plural = "ключи открытых ответов"

    @property
    def is_extended(self):
        return bool(self.keyword_groups)
