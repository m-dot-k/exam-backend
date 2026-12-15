"""Начальные данные: 2 преподавателя (регистрации нет, §7.1), 3 вуза из ТЗ, демо-группа.

    python manage.py seed_demo
Пароль преподавателей берётся из SEED_TEACHER_PASSWORD (.env). Повторный запуск безопасен.
"""
import environ
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import Teacher, TeacherSettings
from apps.catalog.models import Group, Student, Subject, University
from apps.exams.models import TicketTemplate

UNIVERSITIES = ["КГТУ", "Казахский университет", "Университет Арабаева"]
DEMO_STUDENTS = ["Асанов Бакыт", "Иванова Мария", "Токтогулова Айпери"]


class Command(BaseCommand):
    help = "Создать двух преподавателей, вузы из ТЗ и демо-группу"

    def handle(self, *args, **options):
        password = environ.Env().str("SEED_TEACHER_PASSWORD", default="")
        if not password:
            raise CommandError("Задайте SEED_TEACHER_PASSWORD в .env")

        teachers = []
        for username, full_name in [("teacher1", "Преподаватель 1"), ("teacher2", "Преподаватель 2")]:
            t, created = Teacher.objects.get_or_create(username=username,
                                                       defaults={"full_name": full_name})
            if created:
                t.set_password(password)
                t.save()
            TeacherSettings.objects.get_or_create(teacher=t)
            teachers.append(t)

        for name in UNIVERSITIES:
            uni, _ = University.objects.get_or_create(name=name)
            TicketTemplate.objects.get_or_create(university=uni, name="Стандартный")

        uni = University.objects.get(name=UNIVERSITIES[0])
        group, _ = Group.objects.get_or_create(university=uni, name="ИВТ-1-25",
                                               academic_year="2025-2026")
        for n in DEMO_STUDENTS:
            Student.objects.get_or_create(group=group, full_name=n)
        Subject.objects.get_or_create(teacher=teachers[0], name="Информатика")

        self.stdout.write(self.style.SUCCESS(
            "Готово: teacher1, teacher2 (пароль из SEED_TEACHER_PASSWORD), "
            f"{len(UNIVERSITIES)} вуза, группа ИВТ-1-25."
        ))
