import tempfile
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.test import APITestCase

from apps.accounts.models import Teacher
from apps.catalog.models import Group, Student, Subject, University
from apps.exams.models import OpenKey, Option, Question, Test


def make_test(teacher, questions=3):
    uni = University.objects.create(name=f"Вуз {teacher.username}")
    group = Group.objects.create(university=uni, name="ИВТ-1-25")
    Student.objects.create(group=group, full_name="Асанов Бакыт")
    subject = Subject.objects.create(teacher=teacher, name="Информатика")
    test = Test.objects.create(teacher=teacher, subject=subject, group=group, questions_count=2)
    for i in range(1, questions + 1):
        q = Question.objects.create(test=test, number=i, text=f"Вопрос {i}",
                                    type=Question.Type.SINGLE)
        Option.objects.create(question=q, letter="а", text="да", is_correct=True)
        Option.objects.create(question=q, letter="б", text="нет")
    return test


class TeacherIsolationTests(APITestCase):
    def setUp(self):
        self.a = Teacher.objects.create_user("a", password="x-Strong-pass-1")
        self.b = Teacher.objects.create_user("b", password="x-Strong-pass-1")
        self.test_a = make_test(self.a)

    def test_requires_auth(self):
        self.assertEqual(self.client.get("/api/tests/").status_code, 401)

    def test_other_teacher_cannot_see_test(self):
        self.client.force_authenticate(self.b)
        self.assertEqual(self.client.get("/api/tests/").json(), [])
        self.assertEqual(self.client.get(f"/api/tests/{self.test_a.id}/").status_code, 404)
        self.assertEqual(
            self.client.get(f"/api/tests/{self.test_a.id}/questions/").status_code, 404
        )


class LifecycleTests(APITestCase):
    def setUp(self):
        self.t = Teacher.objects.create_user("a", password="x-Strong-pass-1")
        self.client.force_authenticate(self.t)
        self.test = make_test(self.t)

    def test_launch_then_close(self):
        r = self.client.post(f"/api/tests/{self.test.id}/launch/")
        self.assertEqual(r.status_code, 200, r.content)
        code = r.json()["link_code"]
        self.assertTrue(r.json()["qr_png_base64"])

        self.client.force_authenticate(None)
        info = self.client.get(f"/api/t/{code}/")
        self.assertEqual(info.status_code, 200)
        self.assertEqual(info.json()["students"][0]["taken"], False)

        self.client.force_authenticate(self.t)
        self.assertEqual(self.client.post(f"/api/tests/{self.test.id}/close/").status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f"/api/t/{code}/").status_code, 410)

    def test_launch_fails_without_enough_questions(self):
        self.test.questions_count = 10
        self.test.save()
        self.assertEqual(self.client.post(f"/api/tests/{self.test.id}/launch/").status_code, 400)

    def test_running_test_is_read_only(self):
        self.client.post(f"/api/tests/{self.test.id}/launch/")
        r = self.client.patch(f"/api/tests/{self.test.id}/", {"duration_minutes": 5})
        self.assertEqual(r.status_code, 400)

    def test_copy_duplicates_questions(self):
        q = self.test.questions.first()
        q.type = Question.Type.OPEN
        q.save()
        OpenKey.objects.create(question=q, accepted=["роутер"])
        r = self.client.post(f"/api/tests/{self.test.id}/copy/", {})
        self.assertEqual(r.status_code, 201)
        new = Test.objects.get(pk=r.json()["id"])
        self.assertEqual(new.status, Test.Status.DRAFT)
        self.assertEqual(new.questions.count(), 3)
        self.assertEqual(Option.objects.filter(question__test=new).count(), 6)
        self.assertTrue(OpenKey.objects.filter(question__test=new).exists())

    def test_question_needs_correct_option(self):
        r = self.client.post(f"/api/tests/{self.test.id}/questions/", {
            "number": 99, "text": "?", "type": "single",
            "options": [{"letter": "а", "text": "x", "is_correct": False}],
        }, format="json")
        self.assertEqual(r.status_code, 400)


@override_settings(MEDIA_ROOT=tempfile.mkdtemp())
class ManualQuestionTests(APITestCase):
    """Запросы редактора вопросов в приложении."""

    def test_create_edit_image_and_open_question(self):
        teacher = Teacher.objects.create_user(username="editor", password="x")
        self.client.force_authenticate(teacher)
        test = Test.objects.create(teacher=teacher)
        url = f"/api/tests/{test.pk}/questions/"
        body = {"ticket": None, "number": 1, "text": "2+2?", "type": "single", "points": None,
                "options": [{"letter": "а", "text": "4", "is_correct": True},
                            {"letter": "б", "text": "5", "is_correct": False}],
                "open_key": None}
        created = self.client.post(url, body, format="json")
        self.assertEqual(created.status_code, 201, created.content)
        item = f"{url}{created.json()['id']}/"

        duplicate = self.client.post(url, body, format="json")
        self.assertEqual(duplicate.status_code, 400, duplicate.content)
        self.assertIn("number", duplicate.json())

        png = BytesIO()
        Image.new("RGB", (4, 4)).save(png, "PNG")
        upload = SimpleUploadedFile("q.png", png.getvalue(), content_type="image/png")
        r = self.client.patch(item, {"image": upload}, format="multipart")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIn("/media/questions/", r.json()["image"])
        # загрузка картинки не должна стирать варианты
        self.assertEqual(len(r.json()["options"]), 2)

        r = self.client.patch(item, {"image": None}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertIsNone(r.json()["image"])

        body.update(type="open", options=[], open_key={
            "reference": "", "accepted": ["четыре"], "keyword_groups": [], "threshold": None})
        r = self.client.patch(item, body, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["options"], [])
        self.assertEqual(r.json()["open_key"]["accepted"], ["четыре"])

