from django.contrib.auth.models import AbstractUser
from django.db import models


class Teacher(AbstractUser):
    """Преподаватель. Регистрации нет: учётки создаются командой (seed_demo / createsuperuser)."""

    full_name = models.CharField("ФИО", max_length=255, blank=True)

    class Meta:
        verbose_name = "преподаватель"
        verbose_name_plural = "преподаватели"

    def __str__(self):
        return self.full_name or self.username


def default_grade_bounds():
    # Нижние границы оценок в % от максимума. В ТЗ не заданы — уточнить у заказчика.
    return {"excellent": 87, "good": 74, "satisfactory": 61}


class TeacherSettings(models.Model):
    """Настройки по умолчанию для мастера создания теста (§7.2 «Настройки»)."""

    teacher = models.OneToOneField(Teacher, on_delete=models.CASCADE, related_name="settings")
    default_duration_minutes = models.PositiveIntegerField(default=40)
    default_questions_count = models.PositiveIntegerField(default=25)
    default_open_threshold = models.PositiveSmallIntegerField("порог проверки, %", default=70)
    grade_bounds = models.JSONField("границы оценок", default=default_grade_bounds)

    class Meta:
        verbose_name = "настройки преподавателя"
        verbose_name_plural = "настройки преподавателей"
