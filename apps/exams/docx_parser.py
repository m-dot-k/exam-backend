"""Разбор Word-файла с билетами (§5 ТЗ).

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

Правила обработки:
    1. python-docx: пройти document.element.body по порядку (абзацы + таблицы).
    2. Картинки: в run искать a:blip → r:embed → document.part.related_parts[rId].blob,
       сжать Pillow (макс. 1280px, JPEG ~80%) — страница должна грузиться по мобильному интернету.
    3. Терпимость: тире «—», «–», «-»; буквы «а)» и латинские «a)», «c)»; лишние пустые абзацы.
    4. Ошибки собирать, а не падать: {"question": 12, "message": "нет ответа в ключе"}.
    5. Покрыть тестами набор «кривых» файлов (tests/fixtures/*.docx).
"""
import re
from io import BytesIO
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from PIL import Image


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


def paragraphs(container):
    for item in container.iter_inner_content():
        if isinstance(item, Table):
            for row in item.rows:
                for cell in row.cells:
                    yield from paragraphs(cell)
        else:
            yield item


def picture(blob):
    with Image.open(BytesIO(blob)) as image:
        if image.width * image.height > 20000000:
            raise ValueError("Слишком большое изображение")
        image.thumbnail((1280, 1280))
        out = BytesIO()
        image.convert("RGB").save(out, "JPEG", quality=82)
        return out.getvalue()


def parse_docx(fileobj):
    try:
        with ZipFile(fileobj) as archive:
            if sum(f.file_size for f in archive.infolist()) > 50000000:
                return ParseResult(errors=[ParseError("Размер после распаковки больше 50 МБ")])
        fileobj.seek(0)
        return parse_document(Document(fileobj))
    except Exception as exc:
        # python-docx, lxml и Pillow используют разные исключения для повреждённых файлов.
        import logging
        logging.getLogger(__name__).warning("Ошибка чтения DOCX: %s", type(exc).__name__)
        return ParseResult(errors=[ParseError("Не удалось прочитать DOCX или изображение")])


def parse_document(doc):
    result = ParseResult()
    questions, keys = {}, {}
    ticket = current = key_number = None
    in_keys = False
    error = lambda message, n=None: result.errors.append(ParseError(message, n))
    for paragraph in paragraphs(doc):
        for raw in paragraph.text.splitlines():
            line = raw.strip()
            if not line:
                continue
            if line.upper().rstrip(":") == "ОТВЕТЫ":
                in_keys = True
                continue
            if in_keys:
                if m := re.fullmatch(r"(\d+)\s*[-–—]\s*(.*)", line):
                    key_number = int(m[1])
                    if key_number in keys or key_number not in questions:
                        error("Повторный или неизвестный номер ключа", key_number)
                    keys[key_number] = {"answer": m[2]}
                elif key_number is not None and (m := re.fullmatch(
                        r"(КЛЮЧИ|ПОРОГ)\s*:\s*(.*)", line, re.I)):
                    keys[key_number][m[1].upper()] = m[2]
                else:
                    error("Не распознана строка ключа", key_number)
            elif m := re.fullmatch(r"БИЛЕТ\s*№?\s*(\d+)", line, re.I):
                ticket, current = int(m[1]), None
                if not 1 <= ticket <= 2147483647:
                    error("Недопустимый номер билета")
            elif m := re.fullmatch(r"(\d+)\.\s*(.*)", line):
                n = int(m[1])
                if n in questions or not 1 <= n <= 2147483647:
                    error("Повторный или недопустимый номер", n)
                current = questions[n] = ParsedQuestion(n, ticket, m[2], "single")
                result.questions.append(current)
            elif current and (m := re.fullmatch(r"([а-яёa-z])\)\s*(.*)", line, re.I)):
                current.options.append(ParsedOption(m[1].lower(), m[2]))
            elif current:
                current.text = (current.text + " " + line).strip()
            else:
                error("Ожидался номер вопроса")
        if current and not in_keys:
            for rid in paragraph._p.xpath(".//a:blip/@r:embed"):
                if current.image_bytes:
                    error("Допускается одно изображение на вопрос", current.number)
                    break
                current.image_bytes = picture(doc.part.related_parts[rid].blob)
    if not questions:
        error("Нет вопросов")
    for n, q in questions.items():
        if not q.text and not q.image_bytes:
            error("Пустой вопрос", n)
        if n not in keys:
            error("Нет ответа в ключе", n)
            continue
        key = keys[n]
        answer = key["answer"]
        if m := re.fullmatch(r"ОТКРЫТЫЙ\s*:\s*(.*)", answer, re.I):
            q.type = "open"
            if q.options or not m[1]:
                error("Проверьте эталон и уберите варианты открытого вопроса", n)
            if "КЛЮЧИ" in key:
                q.reference = m[1]
                q.keyword_groups = [[s.strip() for s in g.split("|")]
                                    for g in key["КЛЮЧИ"].split(";")]
                if any(not s for g in q.keyword_groups for s in g):
                    error("Пустое ключевое слово", n)
                if "ПОРОГ" in key:
                    value = key["ПОРОГ"].rstrip("%").strip()
                    if not re.fullmatch(r"[0-9]{1,3}", value) or not 1 <= int(value) <= 100:
                        error("Порог должен быть от 1 до 100", n)
                    else:
                        q.threshold = int(value)
            else:
                q.accepted = [s.strip() for s in m[1].split("|")]
                if not all(q.accepted) or "ПОРОГ" in key:
                    error("Проверьте короткий ответ", n)
        else:
            letters = {o.letter for o in q.options}
            correct = {s.strip().lower() for s in answer.split(",")}
            if (not correct <= letters or len(letters) != len(q.options)
                    or any(not o.text for o in q.options) or len(key) > 1):
                error("Проверьте варианты и буквы в ключе", n)
            q.type = "multiple" if len(correct) > 1 else "single"
            for option in q.options:
                option.is_correct = option.letter in correct
    return result
