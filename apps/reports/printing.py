from collections import defaultdict
from io import BytesIO
from xml.sax.saxutils import escape

from docx import Document
from docx.shared import Mm, Pt
from font_roboto import Roboto
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, PageBreak, Paragraph, SimpleDocTemplate, Spacer
from rest_framework.exceptions import ValidationError

pdfmetrics.registerFont(TTFont("Roboto", Roboto))


def blocks(test, number, questions):
    group = test.group
    university = group.university
    if university.logo:
        yield "logo", university.logo
    yield "title", university.name
    for field in (university.faculty, university.department):
        if field:
            yield "center", field
    if not test.template or test.template.show_approval:
        yield "right", "УТВЕРЖДАЮ"
        yield "right", f"Зав. кафедрой ________ {university.head_full_name}"
        yield "right", "«___» __________ 20__ г."
    yield "title", f"ЭКЗАМЕНАЦИОННЫЙ БИЛЕТ № {number}"
    yield "center", "     ".join(filter(None, [
        f"Дисциплина: {test.subject or '________'}",
        f"Направление: {group.direction}" if group.direction else "",
        f"Группа: {group}"]))
    for i, q in enumerate(questions, 1):
        yield "text", f"{i}. {q.text}"
        if q.image:
            yield "image", q.image
        if q.type != "open":
            yield "text", "    ".join(f"{o.letter}) {o.text}" for o in q.options.all())
    yield "right", f"Экзаменатор ________ {test.teacher}"


def tickets(test, fmt):
    if fmt not in ("pdf", "docx") or not test.group_id:
        raise ValidationError("Выберите группу и формат docx или pdf.")
    grouped = defaultdict(list)
    for q in test.questions.select_related("ticket").prefetch_related("options"):
        grouped[q.ticket.number if q.ticket else None].append(q)
    if not grouped:
        raise ValidationError("Нет вопросов для печати.")
    count = getattr(test.template, "tickets_per_sheet", 1)
    output = BytesIO()
    doc = Document()
    section = doc.sections[0]
    section.page_height, section.page_width = Mm(297), Mm(210)
    section.top_margin = section.bottom_margin = Mm(14)
    section.left_margin = section.right_margin = Mm(18)
    story = []
    size = 10 if count == 2 else 12
    for index, (number, questions) in enumerate(grouped.items()):
        if index:
            if index % count == 0:
                doc.add_page_break()
                story.append(PageBreak())
            else:
                doc.add_paragraph()
                story.append(Spacer(1, 22))
        for kind, value in blocks(test, number or "—", questions):
            if kind in ("logo", "image"):
                with value.open("rb") as stream:
                    picture = BytesIO(stream.read())
                image = Image(picture)
                image._restrictSize(48 if kind == "logo" else 240, 40 if kind == "logo" else 95)
                if fmt == "pdf":
                    story.append(image)
                else:
                    doc.add_picture(picture, width=Pt(image.drawWidth))
                continue
            align = {"title": 1, "center": 1, "right": 2}.get(kind, 0)
            font_size = size + (2 if kind == "title" else 0)
            if fmt == "docx":
                p = doc.add_paragraph()
                p.alignment = align
                p.paragraph_format.space_after = Pt(4)
                run = p.add_run(value)
                run.bold = kind == "title"
                run.font.size = Pt(font_size)
            else:
                style = ParagraphStyle(kind, fontName="Roboto", fontSize=font_size,
                                       leading=font_size+3, alignment=align, spaceAfter=5)
                story.append(Paragraph(escape(value), style))
    if fmt == "pdf":
        SimpleDocTemplate(output, pagesize=A4, topMargin=38, bottomMargin=38,
                          leftMargin=46, rightMargin=46).build(story)
    else:
        doc.save(output)
    return output.getvalue()
