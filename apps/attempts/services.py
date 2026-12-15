"""Логика прохождения теста студентом (§4 ТЗ).

Главные правила:
  * время считается только на сервере: Attempt.deadline;
  * засчитывается одна попытка студента (UniqueConstraint + проверки ниже);
  * повтор с того же телефона (cookie) запрещён; совпадение IP — пометка или запрет (Test.ip_policy);
  * сворачивания считаются на сервере; на blur_limit-м сворачивании тест завершается.
"""
import random
import secrets
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException

from apps.catalog.models import Student
from apps.exams.models import Option, Question, Test

from .models import Answer, Attempt

# Запас на сетевую задержку: ответ, отправленный в последнюю секунду, ещё принимается.
ANSWER_GRACE_SECONDS = 10
# Повторные события сворачивания в течение этого времени считаются одним сворачиванием.
BLUR_DEBOUNCE_SECONDS = 3


class AttemptError(APIException):
    """Ошибка прохождения теста с понятным студенту текстом и машинным кодом для frontend."""

    status_code = status.HTTP_409_CONFLICT

    def __init__(self, detail, code, status_code=None):
        super().__init__({"detail": detail, "code": code})
        if status_code:
            self.status_code = status_code


def new_device_token() -> str:
    return secrets.token_urlsafe(24)


# --------------------------------------------------------------------------- старт


def start_attempt(test: Test, student_id: int, ip: str | None,
                  device_token: str) -> tuple[Attempt, bool]:
    """Начать (или продолжить) попытку. Возвращает (attempt, created)."""
    with transaction.atomic():
        # Блокируем тест: старты одного теста идут по очереди, без гонок между студентами.
        test = Test.objects.select_for_update().get(pk=test.pk)
        if test.status != Test.Status.RUNNING:
            raise AttemptError("Тест закрыт.", "test_closed", status.HTTP_410_GONE)

        student = Student.objects.filter(pk=student_id, group_id=test.group_id).first()
        if student is None:
            raise AttemptError("Студент не найден в списке группы.", "unknown_student",
                               status.HTTP_400_BAD_REQUEST)

        active = test.attempts.filter(is_annulled=False)

        # 1. По студенту: одна попытка. Тот же студент с того же телефона — продолжает свою.
        own = active.filter(student=student).first()
        if own is not None:
            if own.device_token == device_token and own.status == Attempt.Status.IN_PROGRESS:
                expire_if_needed(own)
                return own, False
            raise AttemptError("Вы уже начинали этот тест. Повторная попытка не засчитывается.",
                               "already_started", status.HTTP_409_CONFLICT)

        # 2. По устройству: с этого телефона тест уже проходил другой студент.
        if active.filter(device_token=device_token).exists():
            raise AttemptError("С этого телефона тест уже пройден.", "device_used",
                               status.HTTP_403_FORBIDDEN)

        # 3. По IP: у мобильных операторов один IP бывает у многих абонентов (§4.2).
        same_ip = active.filter(ip=ip) if ip else active.none()
        ip_conflict = same_ip.exists()
        if ip_conflict and test.ip_policy == Test.IpPolicy.BLOCK:
            raise AttemptError("С этого IP-адреса тест уже пройден. Обратитесь к преподавателю.",
                               "ip_used", status.HTTP_403_FORBIDDEN)

        question_order, option_order = _build_order(test)
        now = timezone.now()
        try:
            attempt = Attempt.objects.create(
                test=test, student=student, ip=ip, device_token=device_token,
                deadline=now + timedelta(minutes=test.duration_minutes),
                question_order=question_order, option_order=option_order,
                ip_conflict=ip_conflict,
            )
        except IntegrityError:  # подстраховка: уникальность в БД
            raise AttemptError("Вы уже начинали этот тест.", "already_started")
        if ip_conflict:
            same_ip.update(ip_conflict=True)
        return attempt, True


def _build_order(test: Test) -> tuple[list[int], dict[str, list[int]]]:
    """Набор и порядок вопросов и вариантов для одного студента (фиксируется при старте)."""
    ids = list(test.questions.order_by("number").values_list("id", flat=True))
    if test.shuffle:
        chosen = random.sample(ids, k=min(test.questions_count, len(ids)))
    else:
        chosen = ids[: test.questions_count]

    option_order: dict[str, list[int]] = {}
    for qid, oid in (Option.objects.filter(question_id__in=chosen)
                     .order_by("letter").values_list("question_id", "id")):
        option_order.setdefault(str(qid), []).append(oid)
    if test.shuffle:
        for opts in option_order.values():
            random.shuffle(opts)
    return chosen, option_order


# ---------------------------------------------------------------------- состояние


def get_attempt(test: Test, token: str | None) -> Attempt:
    if not token:
        raise AttemptError("Нет токена попытки. Начните тест заново со страницы входа.",
                           "no_attempt", status.HTTP_401_UNAUTHORIZED)
    attempt = (Attempt.objects.select_related("student")
               .filter(test=test, token=token, is_annulled=False).first())
    if attempt is None:
        raise AttemptError("Попытка не найдена.", "no_attempt", status.HTTP_401_UNAUTHORIZED)
    expire_if_needed(attempt)
    return attempt


def seconds_left(attempt: Attempt) -> int:
    if attempt.status != Attempt.Status.IN_PROGRESS:
        return 0
    return max(0, int((attempt.deadline - timezone.now()).total_seconds()))


def expire_if_needed(attempt: Attempt) -> None:
    """Время вышло — завершить попытку с теми ответами, что есть."""
    grace = timedelta(seconds=ANSWER_GRACE_SECONDS)
    if attempt.status == Attempt.Status.IN_PROGRESS and timezone.now() > attempt.deadline + grace:
        finalize_attempt(attempt, Attempt.Status.FINISHED_TIMEOUT)


def expire_overdue(test: Test) -> None:
    """Для экрана наблюдения: завершить все просроченные попытки теста."""
    cutoff = timezone.now() - timedelta(seconds=ANSWER_GRACE_SECONDS)
    for attempt in test.attempts.filter(status=Attempt.Status.IN_PROGRESS, deadline__lt=cutoff):
        finalize_attempt(attempt, Attempt.Status.FINISHED_TIMEOUT)


def answered_positions(attempt: Attempt) -> list[int]:
    answered = set(attempt.answers.values_list("question_id", flat=True))
    return [i for i, qid in enumerate(attempt.question_order, start=1) if qid in answered]


def state(attempt: Attempt) -> dict:
    return {
        "status": attempt.status,
        "student": attempt.student.full_name,
        "seconds_left": seconds_left(attempt),
        "total": len(attempt.question_order),
        "answered_positions": answered_positions(attempt),
        "blur_count": attempt.blur_count,
        "blur_limit": attempt.test.blur_limit,
    }


def _require_in_progress(attempt: Attempt) -> None:
    if attempt.status != Attempt.Status.IN_PROGRESS:
        raise AttemptError("Тест уже завершён.", "attempt_finished")


def question_at(attempt: Attempt, position: int) -> Question:
    if not 1 <= position <= len(attempt.question_order):
        raise AttemptError("Нет такого вопроса.", "bad_position", status.HTTP_404_NOT_FOUND)
    return Question.objects.get(pk=attempt.question_order[position - 1])


def question_payload(attempt: Attempt, position: int, request) -> dict:
    """Вопрос для телефона студента. БЕЗ правильных ответов."""
    _require_in_progress(attempt)
    q = question_at(attempt, position)
    options = {o.id: o for o in q.options.all()}
    ordered = [options[oid] for oid in attempt.option_order.get(str(q.id), []) if oid in options]

    answer = attempt.answers.filter(question=q).first()
    saved = {
        "option_ids": list(answer.selected_options.values_list("id", flat=True)) if answer else [],
        "text": answer.text if answer else "",
    }
    return {
        "id": q.id,
        "position": position,
        "text": q.text,
        "image": request.build_absolute_uri(q.image.url) if q.image else None,
        "type": q.type,
        "options": [{"id": o.id, "letter": o.letter, "text": o.text} for o in ordered],
        "answer": saved,
    }


# --------------------------------------------------------------------------- ответы


@transaction.atomic
def save_answer(attempt: Attempt, position: int, option_ids: list[int] | None,
                text: str | None) -> None:
    """Автосохранение ответа. Пустой ответ удаляет сохранённый (вопрос снова «не отвечен»)."""
    attempt = Attempt.objects.select_for_update().get(pk=attempt.pk)
    _require_in_progress(attempt)
    q = question_at(attempt, position)
    option_ids = list(dict.fromkeys(option_ids or []))
    text = (text or "").strip()

    if q.type == Question.Type.OPEN:
        if option_ids:
            raise AttemptError("Это вопрос с открытым ответом.", "bad_answer",
                               status.HTTP_400_BAD_REQUEST)
        empty = not text
    else:
        if text:
            raise AttemptError("Выберите вариант ответа.", "bad_answer",
                               status.HTTP_400_BAD_REQUEST)
        if q.type == Question.Type.SINGLE and len(option_ids) > 1:
            raise AttemptError("Можно выбрать только один вариант.", "bad_answer",
                               status.HTTP_400_BAD_REQUEST)
        valid = set(q.options.values_list("id", flat=True))
        if not set(option_ids) <= valid:
            raise AttemptError("Неизвестный вариант ответа.", "bad_answer",
                               status.HTTP_400_BAD_REQUEST)
        empty = not option_ids

    if empty:
        Answer.objects.filter(attempt=attempt, question=q).delete()
        return
    answer, _ = Answer.objects.update_or_create(
        attempt=attempt, question=q,
        defaults={"text": text, "verdict": Answer.Verdict.PENDING, "match_percent": None,
                  "points": 0, "manually_set": False},
    )
    answer.selected_options.set(option_ids)


# ----------------------------------------------------------------------- сворачивание


@transaction.atomic
def register_blur(attempt: Attempt) -> dict:
    """Студент ушёл со страницы. Возвращает {"action": "warn" | "finished", "blur_count": n}."""
    attempt = Attempt.objects.select_for_update().select_related("test").get(pk=attempt.pk)
    _require_in_progress(attempt)
    now = timezone.now()
    debounce = timedelta(seconds=BLUR_DEBOUNCE_SECONDS)
    if attempt.last_blur_at is None or now - attempt.last_blur_at >= debounce:
        attempt.blur_count += 1
    attempt.last_blur_at = now
    attempt.save(update_fields=["blur_count", "last_blur_at"])

    limit = attempt.test.blur_limit  # 0 — без автозавершения, только учёт
    if limit and attempt.blur_count >= limit:
        finalize_attempt(attempt, Attempt.Status.FINISHED_BLUR)
        return {"action": "finished", "blur_count": attempt.blur_count}
    return {"action": "warn", "blur_count": attempt.blur_count}


# ------------------------------------------------------------------------ завершение


def finish(attempt: Attempt) -> Attempt:
    _require_in_progress(attempt)
    return finalize_attempt(attempt, Attempt.Status.FINISHED)


@transaction.atomic
def finalize_attempt(attempt: Attempt, status: str) -> Attempt:
    """Завершить попытку с текущими ответами."""
    from apps.grading.services import grade_attempt

    attempt.refresh_from_db(from_queryset=Attempt.objects.select_for_update())
    if attempt.status != Attempt.Status.IN_PROGRESS:
        return attempt
    attempt.status = status
    attempt.finished_at = timezone.now()
    grade_attempt(attempt)
    attempt.save(update_fields=["status", "finished_at"])
    return attempt


def result(attempt: Attempt) -> dict:
    """Итог для студента. Правильные ответы не показываются (§4.5)."""
    graded = attempt.status != Attempt.Status.IN_PROGRESS
    return {
        "status": attempt.status,
        "answered": attempt.answers.count(),
        "total": len(attempt.question_order),
        "graded": graded,
        "correct_count": attempt.correct_count if graded else None,
        "score": attempt.score if graded else None,
        "preliminary": attempt.has_disputed,
    }
