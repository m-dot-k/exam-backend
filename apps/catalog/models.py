"""Справочники: вуз → направление → группа → студенты; предметы преподавателя."""
from django.conf import settings
from django.db import models


class University(models.Model):
    name = models.CharField("название", max_length=255, unique=True)
    faculty = models.CharField("факультет / институт", max_length=255, blank=True)
    department = models.CharField("кафедра", max_length=255, blank=True)
    head_full_name = models.CharField("ФИО зав. кафедрой", max_length=255, blank=True)
    logo = models.ImageField("логотип", upload_to="universities/", blank=True)
    # Шаблон шапки билета (.docx для docxtpl). Образец шапки в ТЗ ещё не приложен.
    header_template = models.FileField("шаблон шапки", upload_to="headers/", blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name = "вуз"
        verbose_name_plural = "вузы"

    def __str__(self):
        return self.name


class Direction(models.Model):
    university = models.ForeignKey(University, on_delete=models.CASCADE, related_name="directions")
    code = models.CharField("код", max_length=32, blank=True)
    name = models.CharField("название", max_length=255)

    class Meta:
        ordering = ["code", "name"]
        unique_together = [("university", "code", "name")]
        verbose_name = "направление"
        verbose_name_plural = "направления"

    def __str__(self):
        return f"{self.code} {self.name}".strip()


class Subject(models.Model):
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="subjects"
    )
    name = models.CharField("название", max_length=255)

    class Meta:
        ordering = ["name"]
        unique_together = [("teacher", "name")]
        verbose_name = "предмет"
        verbose_name_plural = "предметы"

    def __str__(self):
        return self.name


class Group(models.Model):
    class Semester(models.IntegerChoices):
        AUTUMN = 1, "осенний"
        SPRING = 2, "весенний"

    university = models.ForeignKey(University, on_delete=models.PROTECT, related_name="groups")
    direction = models.ForeignKey(
        Direction, on_delete=models.SET_NULL, null=True, blank=True, related_name="groups"
    )
    name = models.CharField("название", max_length=64)  # например, ИВТ-1-25
    academic_year = models.CharField("учебный год", max_length=9, blank=True)  # 2025-2026

    class Meta:
        ordering = ["name"]
        unique_together = [("university", "name", "academic_year")]
        verbose_name = "группа"
        verbose_name_plural = "группы"

    def __str__(self):
        return self.name


class Student(models.Model):
    group = models.ForeignKey(Group, on_delete=models.CASCADE, related_name="students")
    full_name = models.CharField("ФИО", max_length=255)

    class Meta:
        ordering = ["full_name"]
        unique_together = [("group", "full_name")]
        verbose_name = "студент"
        verbose_name_plural = "студенты"

    def __str__(self):
        return self.full_name
