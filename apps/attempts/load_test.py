"""Запуск: python manage.py test apps.attempts.load_test --settings=config.load_test"""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.db import connections
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from apps.accounts.models import Teacher
from apps.catalog.models import Group, University
from apps.exams.models import OpenKey, Test
from apps.exams.services import close_test, launch_test
from apps.reports.services import report


class ConcurrentExam(TransactionTestCase):
    students_count = 60
    questions_count = 25

    def test_simultaneous_exam(self):
        teacher = Teacher.objects.create(username="load_teacher")
        group = Group.objects.create(name="Группа", university=University.objects.create(name="Вуз"))
        students = [group.students.create(full_name=f"Студент {n}").pk
                    for n in range(self.students_count)]
        exam = Test.objects.create(teacher=teacher, group=group, questions_count=self.questions_count)
        for n in range(1, self.questions_count + 1):
            if n % 5 == 0:
                q = exam.questions.create(number=n, text="Синоним маршрутизатора", type="open")
                OpenKey.objects.create(question=q, accepted=["роутер"])
            else:
                q = exam.questions.create(number=n, text="Дважды два?", type="single")
                q.options.create(letter="а", text="4", is_correct=True)
                q.options.create(letter="б", text="5", is_correct=False)

        launch_test(exam)
        self.url = f"/api/t/{exam.link_code}/"
        self.start_gate = Barrier(self.students_count, timeout=60)
        with ThreadPoolExecutor(max_workers=self.students_count) as workers:
            tokens = list(workers.map(self.take_exam, students))
        self.assertEqual(len(set(tokens)), self.students_count)
        self.assertEqual(exam.attempts.count(), self.students_count)
        close_test(exam)
        results = report(exam, details=False)
        self.assertEqual(results["passed"], self.students_count)
        self.assertEqual(results["average_score"], self.questions_count)

    def take_exam(self, student):
        client = APIClient(REMOTE_ADDR=f"10.0.0.{student}")
        try:
            self.start_gate.wait()
            response = client.post(self.url + "start/", {"student_id": student}, format="json")
            self.assertEqual(response.status_code, 201)
            token = response.json()["attempt_token"]
            client.credentials(HTTP_X_ATTEMPT_TOKEN=token)
            for n in range(1, self.questions_count + 1):
                response = client.get(f"{self.url}questions/{n}/")
                self.assertEqual(response.status_code, 200)
                q = response.json()
                if q["type"] == "open":
                    answer = {"text": "роутер"}
                else:
                    answer = {"option_ids": [o["id"] for o in q["options"] if o["text"] == "4"]}
                saved = client.put(f"{self.url}answers/{n}/", answer, format="json")
                self.assertEqual(saved.status_code, 200)
                self.assertEqual(len(saved.json()["answered_positions"]), n)

            response = client.post(self.url + "finish/")
            self.assertEqual(response.status_code, 200)
            result = response.json()
            self.assertTrue(result["graded"])
            self.assertEqual(result["answered"], self.questions_count)
            self.assertEqual(result["correct_count"], self.questions_count)
            self.assertEqual(result["score"], self.questions_count)
            return token
        finally:
            connections.close_all()
