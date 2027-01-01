from datetime import timedelta

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from apps.accounts.models import Teacher
from apps.attempts.models import Attempt
from apps.catalog.models import Group, Student, Subject, University
from apps.exams.models import Option, Question, Test
from apps.exams.services import close_test, launch_test

from .serializers import STUDENT_SERIALIZERS

FORBIDDEN = {"is_correct", "open_key", "accepted", "keyword_groups", "reference", "threshold"}


def field_names(serializer_cls):
    names = set()
    for name, field in serializer_cls().fields.items():
        names.add(name)
        child = getattr(field, "child", field)
        if hasattr(child, "fields"):
            names |= field_names(type(child))
    return names


class StudentSerializersDoNotLeakAnswers(SimpleTestCase):
    """§10.1: правильные ответы никогда не передаются на телефон студента."""

    def test_no_answer_fields(self):
        for cls in STUDENT_SERIALIZERS:
            with self.subTest(serializer=cls.__name__):
                self.assertFalse(field_names(cls) & FORBIDDEN)


# ------------------------------------------------------------------ прохождение теста




class AttemptFlowTests(APITestCase):
    def setUp(self):
        cache.clear()  # сбросить счётчики лимита запросов
        self.teacher = Teacher.objects.create_user("t", password="x-Strong-pass-1")
        uni = University.objects.create(name="КГТУ")
        group = Group.objects.create(university=uni, name="ИВТ-1-25")
        self.s1 = Student.objects.create(group=group, full_name="Асанов Бакыт")
        self.s2 = Student.objects.create(group=group, full_name="Иванова Мария")
        subject = Subject.objects.create(teacher=self.teacher, name="Информатика")
        self.test = Test.objects.create(teacher=self.teacher, subject=subject, group=group,
                                        questions_count=3, duration_minutes=30)
        for i in range(1, 5):
            q = Question.objects.create(test=self.test, number=i, text=f"Вопрос {i}",
                                        type=Question.Type.SINGLE)
            for letter, ok in (("а", True), ("б", False), ("в", False)):
                Option.objects.create(question=q, letter=letter, text=letter, is_correct=ok)
        self.multi = Question.objects.get(test=self.test, number=4)
        self.multi.type = Question.Type.MULTIPLE
        self.multi.save()
        Question.objects.create(test=self.test, number=5, text="Открытый",
                                type=Question.Type.OPEN)
        self.test.questions_count = 5
        self.test.save()
        launch_test(self.test)
        self.base = f"/api/t/{self.test.link_code}"

    # --- помощники
    def start(self, student, ip="10.0.0.1"):
        return self.client.post(f"{self.base}/start/", {"student_id": student.id},
                                format="json", REMOTE_ADDR=ip)

    def auth(self, token):
        return {"HTTP_X_ATTEMPT_TOKEN": token}

    def new_device(self):
        self.client.cookies.clear()

    # --- старт и защита от повтора
    @override_settings(CORS_ALLOWED_ORIGINS=["http://localhost:5173"])
    def test_frontend_can_save_with_attempt_token(self):
        response = self.client.options(
            f"{self.base}/answers/1/",
            HTTP_ORIGIN="http://localhost:5173",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="PUT",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="content-type,x-attempt-token",
        )
        self.assertEqual(response["Access-Control-Allow-Origin"], "http://localhost:5173")
        self.assertIn("x-attempt-token", response["Access-Control-Allow-Headers"].lower())
        self.assertEqual(response["Access-Control-Allow-Credentials"], "true")

    def test_start_creates_attempt_with_server_deadline(self):
        r = self.start(self.s1)
        self.assertEqual(r.status_code, 201, r.content)
        body = r.json()
        self.assertEqual(body["total"], 5)
        self.assertTrue(29 * 60 < body["seconds_left"] <= 30 * 60)
        self.assertIn("exam_device", r.cookies)
        self.assertTrue(self.client.get(f"{self.base}/").json()["students"][0]["taken"])

    def test_same_student_same_phone_resumes(self):
        t1 = self.start(self.s1).json()["attempt_token"]
        r = self.start(self.s1)
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["attempt_token"], t1)

    def test_same_student_other_phone_rejected(self):
        self.start(self.s1)
        self.new_device()
        r = self.start(self.s1, ip="10.0.0.2")
        self.assertEqual(r.status_code, 409)
        self.assertEqual(r.json()["code"], "already_started")

    def test_other_student_same_phone_rejected(self):
        self.start(self.s1)
        r = self.start(self.s2, ip="10.0.0.2")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "device_used")

    def test_same_ip_is_marked_by_default(self):
        self.start(self.s1, ip="10.0.0.9")
        self.new_device()
        r = self.start(self.s2, ip="10.0.0.9")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(Attempt.objects.filter(ip_conflict=True).count(), 2)

    def test_same_ip_blocked_when_policy_block(self):
        Test.objects.filter(pk=self.test.pk).update(ip_policy=Test.IpPolicy.BLOCK)
        self.start(self.s1, ip="10.0.0.9")
        self.new_device()
        r = self.start(self.s2, ip="10.0.0.9")
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "ip_used")

    def test_app_device_header_replaces_cookie(self):
        header = {"HTTP_X_DEVICE_ID": "3f1c2a9e-7b4d-4c1a-9a57-0d2f6b8e1c44"}
        url = f"{self.base}/start/"
        first = self.client.post(url, {"student_id": self.s1.pk}, format="json", **header)
        self.assertEqual(first.status_code, 201)
        self.new_device()  # cookie приложение не отправляет
        r = self.client.post(url, {"student_id": self.s2.pk}, format="json", **header)
        self.assertEqual(r.status_code, 403)
        self.assertEqual(r.json()["code"], "device_used")

    def test_app_origin_may_send_device_header(self):
        r = self.client.options(f"{self.base}/start/", HTTP_ORIGIN="http://localhost",
                                HTTP_ACCESS_CONTROL_REQUEST_METHOD="POST",
                                HTTP_ACCESS_CONTROL_REQUEST_HEADERS="x-device-id")
        self.assertEqual(r["Access-Control-Allow-Origin"], "http://localhost")
        self.assertIn("x-device-id", r["Access-Control-Allow-Headers"])

    def test_unknown_student(self):
        self.assertEqual(self.client.post(f"{self.base}/start/", {"student_id": 999},
                                          format="json").status_code, 400)

    def test_retake_allowed_by_teacher(self):
        self.start(self.s1)
        attempt = Attempt.objects.get()
        self.client.force_authenticate(self.teacher)
        self.client.post(f"/api/attempts/{attempt.id}/allow-retake/")
        self.client.force_authenticate(None)
        self.new_device()
        self.assertEqual(self.start(self.s1, ip="10.0.0.2").status_code, 201)

    # --- вопросы и ответы
    def test_question_has_no_correct_answers_and_stable_order(self):
        token = self.start(self.s1).json()["attempt_token"]
        r1 = self.client.get(f"{self.base}/questions/1/", **self.auth(token))
        self.assertEqual(r1.status_code, 200)
        self.assertNotIn("is_correct", r1.content.decode())
        r2 = self.client.get(f"{self.base}/questions/1/", **self.auth(token))
        self.assertEqual(r1.json(), r2.json())
        self.assertEqual(self.client.get(f"{self.base}/questions/6/",
                                         **self.auth(token)).status_code, 404)

    def test_no_token(self):
        self.start(self.s1)
        r = self.client.get(f"{self.base}/state/")
        self.assertEqual(r.status_code, 401)

    def position_of(self, token, qtype):
        for pos in range(1, 6):
            q = self.client.get(f"{self.base}/questions/{pos}/", **self.auth(token)).json()
            if q["type"] == qtype:
                return pos, q

    def test_save_answers_and_restore(self):
        token = self.start(self.s1).json()["attempt_token"]
        pos, q = self.position_of(token, "single")
        oid = q["options"][0]["id"]
        r = self.client.put(f"{self.base}/answers/{pos}/", {"option_ids": [oid]},
                            format="json", **self.auth(token))
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["answered_positions"], [pos])
        again = self.client.get(f"{self.base}/questions/{pos}/", **self.auth(token)).json()
        self.assertEqual(again["answer"]["option_ids"], [oid])

        # пустой ответ снимает отметку
        self.client.put(f"{self.base}/answers/{pos}/", {"option_ids": []}, format="json",
                        **self.auth(token))
        state = self.client.get(f"{self.base}/state/", **self.auth(token)).json()
        self.assertEqual(state["answered_positions"], [])

        opos, _ = self.position_of(token, "open")
        r = self.client.put(f"{self.base}/answers/{opos}/", {"text": "маршрутизатор"},
                            format="json", **self.auth(token))
        self.assertEqual(r.status_code, 200)

    def test_invalid_answers_rejected(self):
        token = self.start(self.s1).json()["attempt_token"]
        pos, q = self.position_of(token, "single")
        two = [o["id"] for o in q["options"][:2]]
        bad = [
            {"option_ids": two},                       # два варианта в single
            {"option_ids": [999999]},                  # чужой вариант
            {"text": "текст"},                         # текст в вопросе с выбором
        ]
        for body in bad:
            r = self.client.put(f"{self.base}/answers/{pos}/", body, format="json",
                                **self.auth(token))
            self.assertEqual(r.status_code, 400, body)
        mpos, mq = self.position_of(token, "multiple")
        r = self.client.put(f"{self.base}/answers/{mpos}/",
                            {"option_ids": [o["id"] for o in mq["options"][:2]]},
                            format="json", **self.auth(token))
        self.assertEqual(r.status_code, 200)

    # --- таймер
    def test_time_is_up(self):
        token = self.start(self.s1).json()["attempt_token"]
        Attempt.objects.update(deadline=timezone.now() - timedelta(minutes=1))
        r = self.client.put(f"{self.base}/answers/1/", {"option_ids": []}, format="json",
                            **self.auth(token))
        self.assertEqual(r.status_code, 409)
        self.assertEqual(Attempt.objects.get().status, Attempt.Status.FINISHED_TIMEOUT)
        res = self.client.get(f"{self.base}/result/", **self.auth(token)).json()
        self.assertEqual(res["status"], "finished_timeout")

    def test_grace_period_accepts_last_second_answer(self):
        token = self.start(self.s1).json()["attempt_token"]
        Attempt.objects.update(deadline=timezone.now() - timedelta(seconds=3))
        r = self.client.put(f"{self.base}/answers/1/", {"option_ids": []}, format="json",
                            **self.auth(token))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["seconds_left"], 0)

    def test_monitor_expires_overdue_attempts(self):
        self.start(self.s1)
        Attempt.objects.update(deadline=timezone.now() - timedelta(minutes=1))
        self.client.force_authenticate(self.teacher)
        rows = self.client.get(f"/api/tests/{self.test.id}/monitor/").json()
        self.assertEqual(rows[0]["status"], "finished_timeout")

    # --- сворачивание
    def test_blur_warn_then_finish(self):
        token = self.start(self.s1).json()["attempt_token"]
        r = self.client.post(f"{self.base}/blur/", **self.auth(token)).json()
        self.assertEqual(r, {"action": "warn", "blur_count": 1})
        # повтор того же сворачивания сразу же — не считается
        r = self.client.post(f"{self.base}/blur/", **self.auth(token)).json()
        self.assertEqual(r["blur_count"], 1)
        Attempt.objects.update(last_blur_at=timezone.now() - timedelta(seconds=10))
        r = self.client.post(f"{self.base}/blur/", **self.auth(token)).json()
        self.assertEqual(r, {"action": "finished", "blur_count": 2})
        self.assertEqual(Attempt.objects.get().status, Attempt.Status.FINISHED_BLUR)
        self.assertEqual(self.client.post(f"{self.base}/blur/", **self.auth(token)).status_code,
                         409)

    # --- завершение и закрытие
    def test_finish(self):
        token = self.start(self.s1).json()["attempt_token"]
        r = self.client.post(f"{self.base}/finish/", **self.auth(token))
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "finished")
        self.assertEqual(r.json()["total"], 5)
        self.assertEqual(self.client.post(f"{self.base}/finish/", **self.auth(token)).status_code,
                         409)

    def test_close_by_teacher(self):
        token = self.start(self.s1).json()["attempt_token"]
        close_test(self.test)
        self.assertEqual(Attempt.objects.get().status, Attempt.Status.CLOSED_BY_TEACHER)
        self.assertEqual(self.client.get(f"{self.base}/state/", **self.auth(token)).status_code,
                         410)

    def test_shuffle_off_takes_first_questions_in_order(self):
        Test.objects.filter(pk=self.test.pk).update(shuffle=False, questions_count=3)
        token = self.start(self.s1).json()["attempt_token"]
        texts = [self.client.get(f"{self.base}/questions/{p}/", **self.auth(token)).json()["text"]
                 for p in (1, 2, 3)]
        self.assertEqual(texts, ["Вопрос 1", "Вопрос 2", "Вопрос 3"])
