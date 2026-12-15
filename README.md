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

## Проверка одновременной сдачи

В активированном окружении выполните команду

```bash
python manage.py test apps.attempts.load_test --settings=config.load_test
```

60 параллельных клиентов Django начинают экзамен, получают по 25 вопросов,
сохраняют ответы и завершают попытки. Тест проверяет оценки каждого студента
и общий отчёт. Для SQLite используется отдельный временный файл, для PostgreSQL
создаётся отдельная тестовая база (пользователю нужны права CREATEDB и доступ
минимум к 61 соединению). Рабочие данные не используются.

SQLite для локальной разработки использует IMMEDIATE и ожидает блокировку
до 20 секунд. Для сервера используйте PostgreSQL. Docker Compose ждёт готовности
БД перед запуском миграций.

Если фронтенд открыт на другом порту, добавьте его точный адрес в
`CORS_ALLOWED_ORIGINS` в .env, например `http://localhost:5173`.
Используйте одинаковое имя хоста для API и фронтенда, чтобы cookie устройства
сохранялась в браузере. После изменения .env перезапустите сервер.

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

Маршруты описаны в Swagger.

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
| ✅ | `GET /api/tests/sample-docx/` · `POST /api/tests/{id}/upload-docx/` |
| ✅ | `PATCH /api/answers/{id}/` — ручная оценка |
| ✅ | `/api/reports/tests/{id}/`, `/xlsx/`, `/tickets/?fmt=docx\|pdf`, `/api/reports/results/` |

**Студент** (без авторизации, по коду ссылки; закрытый тест → 410)

| | Эндпоинт |
|---|---|
| ✅ | `GET /api/t/{code}/` — вуз, предмет, группа, правила, список ФИО (`taken`) |
| ✅ | `POST /start/` · `GET /state/` · `GET /questions/{n}/` · `PUT /answers/{n}/` · `POST /blur/` · `POST /finish/` · `GET /result/` |

После завершения попытки сервер возвращает graded=true, correct_count и score.
Если preliminary=true, часть ответов ещё проверит преподаватель.

### Как страница студента работает с API

1. `GET /api/t/{code}/` → показать список группы (кто `taken`, тот недоступен).
2. `POST /start/` `{"student_id": 5}` → сохранить `attempt_token` в `localStorage`.
   Сервер ставит cookie устройства `exam_device` — запросы слать с `credentials: "include"`.
3. Все дальнейшие запросы — с заголовком `X-Attempt-Token: <token>`.
4. Таймер на экране — от `seconds_left`. Раз в ~30 с и после перезагрузки сверяться через `GET /state/`.
5. После каждого выбора/ввода — `PUT /answers/{n}/` (`option_ids` или `text`).
6. На `visibilitychange` (hidden) → `POST /blur/`. При возврате: `warn` → окно-предупреждение,
   `finished` → окно «Превышено количество попыток сворачивания».
7. «Завершить тест» → `POST /finish/`. Если таймер дошёл до нуля — тоже `/finish/`
   (сервер в любом случае закроет попытку сам через 10 с после дедлайна).
8. Ошибки приходят как `{"detail": "...", "code": "..."}`; `code`: `already_started`, `device_used`,
   `ip_used`, `attempt_finished`, `no_attempt`, `bad_answer`. Код 410 — тест закрыт.

## Импорт, проверка и отчёты

- Скачайте образец через GET /api/tests/sample-docx/. Для импорта в черновик отправьте
  multipart-поле file. Замена существующего банка требует replace=true.
  При непустом errors изменения не записываются. Одна картинка на вопрос.
- Для нескольких вариантов нужен точный набор. Пропуски и спорные ответы дают 0.
  Веса берутся из вопроса или настроек теста, затем сумма масштабируется до max_score.
  Порог открытого ответа берётся из ключа, настроек преподавателя или равен 70%.
- После закрытия отчёт и Excel поддерживают ?sort=score|name|time. В rows[].answers
  находятся ответы для проверки. PATCH /api/answers/{answer_id}/ с JSON
  {"verdict":"correct"} или {"verdict":"wrong"} пересчитывает балл.
- Средний балл учитывает явившихся, passed — получивших удовлетворительно и выше.
  Границы по умолчанию 61/74/87%. Архив принимает ID вуза, группы, предмета,
  academic_year группы и semester (1 — сентябрь–январь, 2 — февраль–август).
- Печать использует поля вуза, логотип и настройки TicketTemplate.
  PDF создаёт ReportLab с Roboto. Длинные билеты могут занять дополнительные страницы.

## Важные правила

- Сериализаторы студента (`apps/attempts/serializers.py`, секция «Студент») **не должны** содержать
  правильных ответов — это проверяет тест `StudentSerializersDoNotLeakAnswers`.
  Новый сериализатор для студента добавляйте в `STUDENT_SERIALIZERS`.
- Время теста считается только на сервере (`Attempt.deadline`).
- Каждый queryset преподавателя фильтруется по `request.user`.
- За Nginx выставить `NUM_PROXIES=1`, иначе IP студентов определится неверно.

## Открытые вопросы к заказчику

Образец шапки вуза · границы оценок · частичный балл за «несколько вариантов» · сроки.
