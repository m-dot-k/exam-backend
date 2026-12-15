"""Логика прохождения теста. Сейчас здесь только то, что нужно для закрытия теста.

TODO (этап «Страница теста»):
    start_attempt(test, student, ip, device_token)
        - select_for_update по тесту; одна активная попытка на студента (UniqueConstraint);
        - проверка cookie-метки устройства;
        - IP: test.ip_policy == block → отказ, mark → attempt.ip_conflict = True (и у второй попытки);
        - deadline = now + duration; выбрать questions_count вопросов, перемешать (если shuffle),
          перемешать варианты, сохранить в question_order / option_order.
    save_answer(attempt, question_id, option_ids | text)  — только до deadline и в статусе in_progress
    register_blur(attempt) → "warn" | "finished"
    expire_if_needed(attempt) — вызывать в начале каждого запроса студента
"""
from django.utils import timezone

from .models import Attempt


def finalize_attempt(attempt: Attempt, status: str) -> Attempt:
    """Завершить попытку с текущими ответами и посчитать балл."""
    attempt.status = status
    attempt.finished_at = timezone.now()
    # TODO: apps.grading.services.grade_attempt(attempt) — проверка ответов и пересчёт балла
    attempt.save(update_fields=["status", "finished_at"])
    return attempt
