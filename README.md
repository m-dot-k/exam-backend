# Электронный экзамен — backend

Django 5.1 + DRF + JWT + PostgreSQL. Документация API: **`/api/docs/`** (Swagger), схема — `/api/schema/`.

## Запуск локально

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # заполнить SECRET_KEY и SEED_TEACHER_PASSWORD
python manage.py migrate
python manage.py seed_demo    # teacher1, teacher2, 3 вуза, группа ИВТ-1-25
python manage.py runserver
python manage.py test
```

Через Docker (PostgreSQL): `docker compose up --build`, затем
`docker compose exec web python manage.py seed_demo`.

## Структура

| Приложение | Что внутри |
|---|---|
| `accounts` | Преподаватель (кастомный `User`), вход по JWT, смена пароля, настройки по умолчанию |
| `catalog` | Вузы, направления, предметы, группы, студенты |
| `exams` | Тест, билеты, вопросы, варианты, ключи открытых ответов, шаблон печати; парсер Word |
| `attempts` | Попытка и ответы студента; API страницы теста `/api/t/<code>/` |
| `grading` | Проверка ответов без ИИ (§6) |
| `reports` | Отчёт, Excel, печать билетов, архив |

## Статус эндпоинтов

✅ работает · 🚧 заглушка (501, схема уже в Swagger)

**Преподаватель** (заголовок `Authorization: Bearer <access>`)

| | Эндпоинт |
|---|---|
| ✅ | `POST /api/auth/login/`, `/refresh/`, `GET /me/`, `POST /change-password/`, `GET/PUT /settings/` |
| ✅ | CRUD `/api/universities/`, `/directions/`, `/subjects/`, `/groups/`, `/students/`, `/ticket-templates/` |
| ✅ | `GET/POST /api/groups/{id}/students/` — список / вставка ФИО столбиком |
| ✅ | CRUD `/api/tests/` (мастер сохраняет черновик PATCH-ами) |
| ✅ | CRUD `/api/tests/{id}/questions/` (с вариантами и ключом) |
| ✅ | `POST /api/tests/{id}/launch/` → ссылка + QR · `GET /link/` · `POST /close/` · `POST /copy/` · `GET /monitor/` |
| ✅ | `GET /api/attempts/?test=` · `POST /api/attempts/{id}/allow-retake/` |
| 🚧 | `GET /api/tests/sample-docx/` · `POST /api/tests/{id}/upload-docx/` |
| 🚧 | `PATCH /api/answers/{id}/` — ручная оценка |
| 🚧 | `/api/reports/tests/{id}/`, `/xlsx/`, `/tickets/?fmt=docx\|pdf`, `/api/reports/results/` |

**Студент** (без авторизации, по коду ссылки; закрытый тест → 410)

| | Эндпоинт |
|---|---|
| ✅ | `GET /api/t/{code}/` — вуз, предмет, группа, правила, список ФИО (`taken`) |
| 🚧 | `POST /start/` · `GET /state/` · `GET /questions/{n}/` · `PUT /answers/{n}/` · `POST /blur/` · `POST /finish/` |

## Что дальше (по порядку)

1. `apps/attempts/services.py` — старт попытки, серверный таймер, защита от повтора (студент / IP / cookie), сворачивания.
2. `apps/grading/services.py` — проверка ответов (план алгоритма в docstring).
3. `apps/exams/docx_parser.py` — разбор Word + образец файла.
4. `apps/reports/views.py` — отчёт, Excel, печать.

## Важные правила

- Сериализаторы студента (`apps/attempts/serializers.py`, секция «Студент») **не должны** содержать
  правильных ответов — это проверяет тест `StudentSerializersDoNotLeakAnswers`.
  Новый сериализатор для студента добавляйте в `STUDENT_SERIALIZERS`.
- Время теста считается только на сервере (`Attempt.deadline`).
- Каждый queryset преподавателя фильтруется по `request.user`.
- За Nginx выставить `NUM_PROXIES=1`, иначе IP студентов определится неверно.

## Открытые вопросы к заказчику

Образец шапки вуза · границы оценок · частичный балл за «несколько вариантов» · сроки.
