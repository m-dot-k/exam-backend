from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from rest_framework.exceptions import ValidationError

from apps.accounts.models import default_grade_bounds
from apps.attempts.models import Attempt
from apps.grading.services import weight


def report(test, sort="score", details=True):
    if test.status != "closed" or not test.group_id:
        raise ValidationError("Отчёт доступен после закрытия теста с группой.")
    bounds = default_grade_bounds()
    settings = getattr(test.teacher, "settings", None)
    if settings:
        bounds.update(settings.grade_bounds)
    distribution = dict.fromkeys(["excellent", "good", "satisfactory", "fail"], 0)
    bank = {q.pk: q for q in test.questions.all()}
    attempts = test.attempts.filter(is_annulled=False).select_related("student")
    if details:
        attempts = attempts.prefetch_related("answers__selected_options")
    active = {a.student_id: a for a in attempts}
    students = {s.pk: s for s in test.group.students.all()}
    students.update({pk: a.student for pk, a in active.items()})
    rows = []
    for pk, student in students.items():
        a = active.get(pk)
        row = dict(student_id=pk, full_name=student.full_name, attempt_id=None,
                   correct_count=0, score=0, duration_seconds=None, blur_count=0,
                   status="no_show", has_disputed=False, ip_conflict=False)
        if a:
            maximum = test.max_score
            if maximum is None:
                maximum = sum(weight(bank[i], test) for i in a.question_order if i in bank)
            pct = a.score * 100 / maximum if maximum else 0
            grade = next((k for k in ("excellent", "good", "satisfactory")
                          if pct >= bounds[k]), "fail")
            distribution[grade] += 1
            end = min(a.finished_at or a.deadline, a.deadline)
            row.update(attempt_id=a.pk, correct_count=a.correct_count, score=a.score,
                       duration_seconds=max(0, int((end-a.started_at).total_seconds())),
                       blur_count=a.blur_count, status=a.status, has_disputed=a.has_disputed,
                       ip_conflict=a.ip_conflict, grade=grade)
            if details:
                answers = {ans.question_id: ans for ans in a.answers.all()}
                row["answers"] = [answer_detail(bank[i], answers.get(i))
                                  for i in a.question_order if i in bank]
        rows.append(row)
    orders = {"score": lambda r: (r["attempt_id"] is None, -r["score"], r["full_name"]),
              "name": lambda r: r["full_name"].casefold(),
              "time": lambda r: (r["duration_seconds"] is None, r["duration_seconds"])}
    if sort not in orders:
        raise ValidationError("sort: score, name или time")
    rows.sort(key=orders[sort])
    return dict(test_id=test.pk, university=test.group.university.name,
                subject=str(test.subject or ""), group=test.group.name,
                date=test.exam_date or (test.closed_at and test.closed_at.date()),
                average_score=round(sum(a.score for a in active.values()) / max(1, len(active)), 2),
                passed=len(active)-distribution["fail"], total=len(rows),
                grade_distribution=distribution, rows=rows)


def answer_detail(q, answer):
    return dict(question_id=q.pk, question=q.text, type=q.type,
                answer_id=answer.pk if answer else None,
                text=answer.text if answer else "",
                selected=[o.text for o in answer.selected_options.all()] if answer else [],
                verdict=answer.verdict if answer else "unanswered",
                match_percent=answer.match_percent if answer else None,
                manually_set=bool(answer and answer.manually_set))


def spreadsheet(data):
    book = Workbook()
    sheet = book.active
    sheet.title = "Результаты"
    sheet.append([data["university"], data["subject"], data["group"], data["date"]])
    sheet.append(["№", "ФИО", "Верно", "Балл", "Время, с", "Сворачиваний", "Статус", "Отметки"])
    statuses = dict(Attempt.Status.choices, no_show="не явился")
    for i, row in enumerate(data["rows"], 1):
        notes = []
        if row["has_disputed"]:
            notes.append("Спорные ответы")
        if row["ip_conflict"]:
            notes.append("Совпадение IP")
        sheet.append([i, row["full_name"], row["correct_count"], row["score"],
                      row["duration_seconds"], row["blur_count"], statuses[row["status"]],
                      ", ".join(notes)])
        if row["has_disputed"]:
            sheet.cell(i+2, 8).fill = PatternFill("solid", fgColor="FFF2A0")
    for row in sheet:
        for cell in row:
            if isinstance(cell.value, str):
                cell.data_type = "s"
            if cell.row == 2:
                cell.font = Font(bold=True, color="FFFFFF")
                cell.fill = PatternFill("solid", fgColor="224468")
    for col, width in zip("ABCDEFGH", [15, 38, 18, 14, 14, 18, 32, 36]):
        sheet.column_dimensions[col].width = width
    sheet.freeze_panes = "C3"
    sheet.auto_filter.ref = f"A2:H{sheet.max_row}"
    out = BytesIO()
    book.save(out)
    return out.getvalue()
