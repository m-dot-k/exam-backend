from dataclasses import asdict
from io import BytesIO

from django.core.files.base import ContentFile
from django.db import transaction
from docx import Document
from rest_framework.exceptions import ValidationError

from .docx_parser import parse_docx
from .models import Test
from .serializers import QuestionSerializer


def sample():
    doc = Document()
    for line in """БИЛЕТ № 1
1. Какой протокол защищает передачу веб-страниц?
а) HTTP
б) HTTPS
2. Выберите устройства ввода
а) клавиатура
б) монитор
в) сканер
БИЛЕТ № 2
3. Как называется устройство маршрутизации пакетов?
4. Что такое инкапсуляция?
ОТВЕТЫ
1 — б
2 — а, в
3 — ОТКРЫТЫЙ: маршрутизатор | роутер | router
4 — ОТКРЫТЫЙ: объединение данных и методов в классе и сокрытие деталей
КЛЮЧИ: данные | поля; методы | функции; класс | объект; сокрытие | скрыть | private
ПОРОГ: 75""".splitlines():
        doc.add_paragraph(line)
    out = BytesIO()
    doc.save(out)
    return out.getvalue()


def import_questions(test, file, replace=False):
    parsed = parse_docx(file)
    items = parsed.questions
    report = dict(tickets=len({q.ticket_number for q in items if q.ticket_number is not None}),
                  questions=len(items), with_images=sum(bool(q.image_bytes) for q in items),
                  open_questions=sum(q.type == "open" for q in items),
                  errors=[asdict(e) for e in parsed.errors])
    if parsed.errors:
        return report
    with transaction.atomic():
        test = Test.objects.select_for_update().get(pk=test.pk)
        if test.status != "draft":
            raise ValidationError("Загрузка возможна только в черновик.")
        if test.questions.exists() or test.tickets.exists():
            if not replace:
                raise ValidationError("Для замены банка передайте replace=true.")
            test.questions.all().delete()
            test.tickets.all().delete()
        for item in items:
            data = asdict(item)
            number = data.pop("ticket_number")
            if number is not None:
                data["ticket"] = test.tickets.get_or_create(number=number)[0]
            image = data.pop("image_bytes")
            if image:
                data["image"] = ContentFile(image, name=f"{item.number}.jpg")
            key = {k: data.pop(k) for k in ("accepted", "reference", "keyword_groups", "threshold")}
            if item.type == "open":
                data["open_key"] = key
            QuestionSerializer().create(dict(data, test=test))
    return report
