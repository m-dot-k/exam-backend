"""Проверка ответов без ИИ (§6 ТЗ). ЗАГЛУШКА — этап «Проверка ответов».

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
from dataclasses import dataclass

DEFAULT_THRESHOLD = 70
DISPUTED_FROM = 40


@dataclass
class OpenVerdict:
    verdict: str  # correct | wrong | disputed
    match_percent: int


def normalize(text: str) -> str:
    raise NotImplementedError


def lemmatize(text: str) -> list[str]:
    raise NotImplementedError


def fuzzy_equal(a: str, b: str) -> bool:
    raise NotImplementedError


def check_short(answer: str, accepted: list[str]) -> bool:
    raise NotImplementedError


def check_extended(answer: str, keyword_groups: list[list[str]],
                   threshold: int | None = None) -> OpenVerdict:
    raise NotImplementedError


def grade_attempt(attempt) -> None:
    """Проставить verdict/points всем ответам попытки и пересчитать correct_count, score,
    has_disputed. Ответы с manually_set=True не трогать."""
    raise NotImplementedError
