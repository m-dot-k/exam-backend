"""Бизнес-логика тестов: запуск, закрытие, копирование."""
import base64
import io

import qrcode
from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import OpenKey, Option, Question, Test, Ticket, generate_link_code


def student_link(test: Test) -> str:
    return f"{settings.STUDENT_APP_URL}{test.link_code}"


def qr_png_base64(data: str) -> str:
    buf = io.BytesIO()
    qrcode.make(data).save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode()


def launch_test(test: Test) -> Test:
    if test.status != Test.Status.DRAFT:
        raise ValidationError("Тест уже запущен или закрыт.")
    if not test.group_id:
        raise ValidationError("Не выбрана группа.")
    if not test.group.students.exists():
        raise ValidationError("В группе нет студентов.")
    total = test.questions.count()
    if total == 0:
        raise ValidationError("Не загружены вопросы.")
    if test.questions_count > total:
        raise ValidationError(f"Нужно {test.questions_count} вопросов, загружено {total}.")

    for _ in range(5):  # на случай крайне маловероятной коллизии кода
        test.link_code = generate_link_code()
        test.status = Test.Status.RUNNING
        test.launched_at = timezone.now()
        try:
            with transaction.atomic():
                test.save(update_fields=["link_code", "status", "launched_at"])
            return test
        except IntegrityError:
            continue
    raise RuntimeError("Не удалось сгенерировать уникальную ссылку.")


@transaction.atomic
def close_test(test: Test) -> Test:
    """Закрыть тест: ссылка перестаёт открываться, незавершённые попытки сохраняются как есть."""
    from apps.attempts.models import Attempt
    from apps.attempts.services import finalize_attempt

    if test.status != Test.Status.RUNNING:
        raise ValidationError("Тест не идёт.")
    test.status = Test.Status.CLOSED
    test.closed_at = timezone.now()
    test.save(update_fields=["status", "closed_at"])
    for attempt in test.attempts.filter(status=Attempt.Status.IN_PROGRESS, is_annulled=False):
        finalize_attempt(attempt, Attempt.Status.CLOSED_BY_TEACHER)
    return test


@transaction.atomic
def copy_test(test: Test, group=None) -> Test:
    """Копия теста (вместе с билетами и вопросами) для другой группы или повторного запуска."""
    old_id = test.id
    new = Test.objects.get(pk=old_id)
    new.pk = None
    new.status = Test.Status.DRAFT
    new.link_code = None
    new.launched_at = new.closed_at = None
    new.exam_date = None
    new.wizard_step = 1
    if group is not None:
        new.group = group
    new.save()

    ticket_map = {}
    for ticket in Ticket.objects.filter(test_id=old_id):
        ticket_map[ticket.id] = Ticket.objects.create(test=new, number=ticket.number)

    for q in Question.objects.filter(test_id=old_id).prefetch_related("options"):
        options = list(q.options.all())
        open_key = OpenKey.objects.filter(question=q).first()
        q_old_ticket = q.ticket_id
        q.pk = None
        q.test = new
        q.ticket = ticket_map.get(q_old_ticket)
        q.save()  # файл картинки переиспользуется (тот же путь)
        Option.objects.bulk_create(
            Option(question=q, letter=o.letter, text=o.text, is_correct=o.is_correct)
            for o in options
        )
        if open_key:
            open_key.pk = None
            open_key.question = q
            open_key.save()
    return new


def parse_report_counts(test: Test) -> dict:
    agg = test.questions.aggregate(total=Count("id"))
    return {
        "tickets": test.tickets.count(),
        "questions": agg["total"],
        "with_images": test.questions.exclude(image="").count(),
        "open_questions": test.questions.filter(type=Question.Type.OPEN).count(),
    }
