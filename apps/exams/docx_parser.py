"""Разбор Word-файла с билетами (§5 ТЗ). ЗАГЛУШКА — этап 2.

Формат:
    БИЛЕТ № 1
    1. Текст вопроса?
    а) вариант
    б) вариант
    [картинка между номером вопроса и следующим вопросом → прикрепляется к вопросу]
    ...
    ОТВЕТЫ
    1 — б
    2 — а, в
    3 — ОТКРЫТЫЙ: маршрутизатор | роутер | router
    4 — ОТКРЫТЫЙ: эталонный ответ
        КЛЮЧИ: данные | поля; методы | функции; класс | объект
        ПОРОГ: 75

План реализации:
    1. python-docx: пройти document.element.body по порядку (абзацы + таблицы).
    2. Картинки: в run искать a:blip → r:embed → document.part.related_parts[rId].blob,
       сжать Pillow (макс. 1280px, JPEG ~80%) — страница должна грузиться по мобильному интернету.
    3. Терпимость: тире «—», «–», «-»; буквы «а)» и латинские «a)», «c)»; лишние пустые абзацы.
    4. Ошибки собирать, а не падать: {"question": 12, "message": "нет ответа в ключе"}.
    5. Покрыть тестами набор «кривых» файлов (tests/fixtures/*.docx).
"""
from dataclasses import dataclass, field


@dataclass
class ParsedOption:
    letter: str
    text: str
    is_correct: bool = False


@dataclass
class ParsedQuestion:
    number: int
    ticket_number: int | None
    text: str
    type: str  # single | multiple | open
    options: list[ParsedOption] = field(default_factory=list)
    image_bytes: bytes | None = None
    accepted: list[str] = field(default_factory=list)
    reference: str = ""
    keyword_groups: list[list[str]] = field(default_factory=list)
    threshold: int | None = None


@dataclass
class ParseError:
    message: str
    question: int | None = None


@dataclass
class ParseResult:
    questions: list[ParsedQuestion] = field(default_factory=list)
    errors: list[ParseError] = field(default_factory=list)


def parse_docx(fileobj) -> ParseResult:
    raise NotImplementedError("Разбор Word — этап 2")
