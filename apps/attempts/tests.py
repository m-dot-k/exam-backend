from django.test import SimpleTestCase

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
