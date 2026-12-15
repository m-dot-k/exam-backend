"""Проверка ответов без ИИ (§6 ТЗ).

Модуль намеренно не зависит от Django в части алгоритма (функции над строками),
чтобы его было легко покрыть юнит-тестами.

Алгоритм открытого ответа:
    1. normalize: нижний регистр, ё→е, убрать пунктуацию и лишние пробелы.
    2. lemmatize: pymorphy3 (MorphAnalyzer().parse(word)[0].normal_form), кэшировать.
    3. fuzzy_equal: Левенштейн (rapidfuzz.distance.Levenshtein) ≤ 1 для слов до 6 букв, ≤ 2 — длиннее.
    4. Короткий ответ: верно, если совпал с любым из accepted.
    5. Развёрнутый: доля групп keyword_groups, где найден хотя бы один синоним.
       ≥ порога (70 % или OpenKey.threshold) → верно; 40 %..порог → спорно; < 40 % → неверно.

Пример из ТЗ: «это когда поля и методы объединены в классе и скрыты от других» → 100 %, верно;
              «это класс с методами» → 50 %, спорно.

Вопросы с выбором: single — совпала буква; multiple — совпало множество целиком
(частичный балл в ТЗ не описан — уточнить у заказчика).
"""
import re
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache

from pymorphy3 import MorphAnalyzer
from rapidfuzz.distance import Levenshtein


from dataclasses import dataclass

DEFAULT_THRESHOLD = 70
DISPUTED_FROM = 40


@dataclass
class OpenVerdict:
    verdict: str  # correct | wrong | disputed
    match_percent: int


def normalize(text):
    return " ".join(re.findall(r"-?\d+(?:[.,]\d+)?|[^\W\d_]+", text.lower().replace("ё", "е")))


@lru_cache(maxsize=1)
def morphology():
    return MorphAnalyzer()


@lru_cache(maxsize=20000)
def lemma(word):
    if not word.isalpha():
        return word.replace(",", ".")
    variants = morphology().parse(word)
    best = variants[0]
    # «Скрыты» может быть и кратким прилагательным, и причастием от «скрыть».
    if best.tag.POS == "ADJS":
        best = next((v for v in variants if v.tag.POS == "PRTS"), best)
    return best.normal_form.replace("ё", "е")


def lemmatize(text):
    return [lemma(w) for w in normalize(text).split()]


def fuzzy_equal(a, b):
    if a == b:
        return True
    if not (a.isalpha() and b.isalpha()):
        return False
    limit = 1 if len(b) <= 6 else 2
    return Levenshtein.distance(a, b, score_cutoff=limit) <= limit


def matches(words, key, whole=False):
    target = lemmatize(key)
    if not target or (whole and len(words) != len(target)):
        return False
    return any(all(fuzzy_equal(words[i+j], w) for j, w in enumerate(target))
               for i in range(len(words)-len(target)+1))


def check_short(answer, accepted):
    words = lemmatize(answer)
    return any(matches(words, key, True) for key in accepted)


def check_extended(answer, keyword_groups, threshold=None):
    words = lemmatize(answer)
    hits = sum(any(matches(words, key) for key in group) for group in keyword_groups)
    pct = 100 * hits / max(1, len(keyword_groups))
    limit = DEFAULT_THRESHOLD if threshold is None else threshold
    verdict = "correct" if pct >= limit else "disputed" if pct >= DISPUTED_FROM else "wrong"
    return OpenVerdict(verdict, round(pct))


def weight(question, test):
    return question.points if question.points is not None else test.points_per_question


def grade_attempt(attempt):
    from apps.attempts.models import Answer

    test = attempt.test
    questions = test.questions.filter(pk__in=attempt.question_order).select_related(
        "open_key").prefetch_related("options")
    answers = {a.question_id: a for a in attempt.answers.prefetch_related("selected_options")}
    threshold = getattr(getattr(test.teacher, "settings", None), "default_open_threshold", 70)
    maximum = earned = Decimal(0)
    attempt.correct_count = 0
    attempt.has_disputed = False
    for q in questions:
        points = weight(q, test)
        maximum += points
        a = answers.get(q.pk)
        if not a:
            continue
        if not a.manually_set:
            a.verdict = "wrong"
            if q.type != "open":
                expected = {o.pk for o in q.options.all() if o.is_correct}
                if expected and expected == {o.pk for o in a.selected_options.all()}:
                    a.verdict = "correct"
            elif hasattr(q, "open_key"):
                key = q.open_key
                if key.keyword_groups:
                    result = check_extended(a.text, key.keyword_groups, key.threshold or threshold)
                    a.verdict, a.match_percent = result.verdict, result.match_percent
                elif check_short(a.text, key.accepted or [key.reference]):
                    a.verdict = "correct"
        a.points = points if a.verdict == "correct" else 0
        earned += a.points
        attempt.correct_count += int(a.verdict == "correct")
        attempt.has_disputed |= a.verdict == "disputed"
    Answer.objects.bulk_update(answers.values(), ["verdict", "points", "match_percent"])
    if test.max_score is not None and maximum:
        earned = earned * test.max_score / maximum
    attempt.score = earned.quantize(Decimal(".01"), rounding=ROUND_HALF_UP)
    attempt.save(update_fields=["correct_count", "score", "has_disputed"])
