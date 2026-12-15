"""Отдельная БД для многопоточного теста, в том числе файловая SQLite."""

from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from .settings import *  # noqa: F403
from .settings import DATABASES

database = DATABASES["default"]
if database["ENGINE"] == "django.db.backends.sqlite3":
    # Общая SQLite :memory: использует другую модель блокировок.
    _directory = TemporaryDirectory(prefix="exam-load-")
    database["TEST"] = {"NAME": str(Path(_directory.name) / "test.sqlite3")}
else:
    database["TEST"] = {"NAME": f"test_exam_{uuid4().hex}"}
