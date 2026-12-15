from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from docx import Document
from openpyxl import load_workbook
from rest_framework.test import APITestCase

from apps.accounts.models import Teacher
from apps.attempts.services import finalize_attempt
from apps.catalog.models import Group, University
from apps.exams.models import Test, TicketTemplate
from apps.exams.imports import sample
from apps.grading.services import check_extended, check_short


class ExamFlow(APITestCase):
    def setUp(self):
        self.owner = Teacher.objects.create(username="owner")
        self.client.force_authenticate(self.owner)
        uni = University.objects.create(name="Вуз")
        group = Group.objects.create(name="ИТ", university=uni)
        self.student = group.students.create(full_name="Иван")
        group.students.create(full_name="Анна")
        self.test = Test.objects.create(teacher=self.owner, group=group, max_score=100,
                                        template=TicketTemplate.objects.create(university=uni))
        self.url = f"/api/reports/tests/{self.test.pk}/"
        self.upload = f"/api/tests/{self.test.pk}/upload-docx/"
        response = self.client.post(self.upload, {"file": SimpleUploadedFile("test.docx", sample())})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["errors"], [])
        self.assertEqual(response.data["questions"], 4)

    def test_grading(self):
        self.assertTrue(check_short("маршрутизатр", ["маршрутизатор"]))
        self.assertFalse(check_short("17", ["18"]))
        key = self.test.questions.last().open_key
        result = check_extended("это когда поля и методы объединены в классе и скрыты от других",
                                key.keyword_groups)
        self.assertEqual(result.match_percent, 100)

    def test_flow(self):
        questions = list(self.test.questions.all())
        a = self.test.attempts.create(student=self.student, deadline=timezone.now(),
                                      question_order=[q.pk for q in questions])
        for q in questions[:2]:
            a.answers.create(question=q).selected_options.set(q.options.filter(is_correct=True))
        disputed = a.answers.create(question=questions[-1], text="это класс с методами")
        finalize_attempt(a, "finished")
        self.assertTrue(a.has_disputed)
        self.assertEqual(a.score, 50)
        self.test.status = "closed"
        self.test.closed_at = timezone.now()
        self.test.save()
        rows = self.client.get(self.url).data["rows"]
        self.assertEqual(rows[1]["status"], "no_show")
        self.assertEqual(rows[0]["answers"][-1]["match_percent"], 50)
        path = f"/api/answers/{disputed.pk}/"
        self.assertEqual(self.client.patch(path, {"verdict":"correct"}).status_code, 200)
        a.refresh_from_db()
        self.assertFalse(a.has_disputed)
        self.assertEqual(a.score, 75)
        sheet = load_workbook(BytesIO(self.client.get(self.url+"xlsx/").content)).active
        self.assertEqual(sheet["D3"].value, 75)
        self.assertEqual(len(self.client.get("/api/reports/results/").data), 1)
        self.client.force_authenticate(Teacher.objects.create(username="other"))
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.patch(path, {"verdict":"wrong"}).status_code, 404)

    def test_tickets(self):
        url = self.url+"tickets/"
        doc = Document(BytesIO(self.client.get(url).content))
        self.assertIn("УТВЕРЖДАЮ", [p.text for p in doc.paragraphs])
        self.assertTrue(self.client.get(url+"?fmt=pdf").content.startswith(b"%PDF"))

    def test_invalid_upload(self):
        data = {"replace": True, "file": SimpleUploadedFile("bad.docx", b"bad")}
        self.assertTrue(self.client.post(self.upload, data).data["errors"])
        self.assertEqual(self.test.questions.count(), 4)

    def test_picture_and_table(self):
        from PIL import Image
        from django.test import override_settings
        from tempfile import TemporaryDirectory

        doc = Document()
        doc.add_paragraph("БИЛЕТ № 1")
        doc.add_table(rows=1, cols=1).cell(0, 0).text = "1. Назовите цвет"
        img = BytesIO()
        Image.new("RGB", (50, 40), "red").save(img, "PNG")
        doc.add_picture(img)
        doc.add_paragraph("ОТВЕТЫ\n1 — ОТКРЫТЫЙ: красный")
        stream = BytesIO()
        doc.save(stream)
        with TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            data = {"replace": True, "file": SimpleUploadedFile("file.docx", stream.getvalue())}
            response = self.client.post(self.upload, data)
            self.assertEqual(response.data["errors"], [])
            self.assertEqual(response.data["with_images"], 1)
            self.assertEqual(self.test.questions.count(), 1)
            doc = Document(BytesIO(self.client.get(self.url+"tickets/").content))
            self.assertEqual(len(doc.inline_shapes), 1)
            self.assertTrue(self.client.get(self.url+"tickets/?fmt=pdf").content.startswith(b"%PDF"))
