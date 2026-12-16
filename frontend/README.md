# Электронный экзамен — frontend

Vite + React + TypeScript + Tailwind CSS. Здесь кабинет преподавателя.
Страница студента `/t/:code` пока пустая: роут есть, но ничего не выводит.

## Запуск

Нужен Node.js 20.19+ или 22.12+.

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```

Сначала запустите backend на `http://localhost:8000` (см. README в корне).
Dev-сервер Vite проксирует `/api` и `/media` на backend, поэтому CORS не нужен.
Другой адрес backend задаётся переменной `VITE_PROXY_TARGET` в `frontend/.env`.

Проверка и сборка:

```bash
npm run typecheck    # tsc -b: проверяет оба проекта (src и vite.config.ts)
npm run build        # проверка типов + сборка в dist/
```

`npx tsc --noEmit` в корне `frontend/` сам ничего не проверяет.
В `tsconfig.json` стоит `"files": []`, а код подключён через `references`.
Чтобы проверить код этой командой, укажите проект: `npx tsc --noEmit -p tsconfig.app.json`.

Если фронт и API работают на разных хостах, при сборке задайте `VITE_API_URL`.
Тогда адрес фронта нужно добавить в `CORS_ALLOWED_ORIGINS` backend.
Сервер должен отдавать `index.html` на любой путь, кроме `/api` и `/media`.

## Кабинет преподавателя — `src/pages/teacher/`

| Файл | Роут | API |
|---|---|---|
| `Login.tsx` | `/login` | `POST /api/auth/login/` → access + refresh в localStorage, `GET /api/auth/me/`; access обновляется через `POST /api/auth/refresh/` |
| `Layout.tsx` | — | Шапка и меню: Главная, Создать тест, Мои тесты, Результаты, Печать билетов, Справочники, Настройки |
| `Dashboard.tsx` | `/` | `GET /api/tests/?status=running` и `?status=closed` |
| `Wizard.tsx` + `wizard/` | `/tests/new`, `/tests/:id/edit` | Мастер из 8 шагов, см. ниже |
| `TestsList.tsx` | `/tests` | `GET /api/tests/`, `POST /copy/`, `POST /close/` (и `DELETE` черновика) |
| `Monitor.tsx` | `/tests/:id/monitor` | `GET /monitor/` раз в 4 с, `GET /link/` (ссылка + QR), `POST /api/attempts/{id}/allow-retake/`, `POST /close/` |
| `Report.tsx` | `/tests/:id/report` | `GET /api/reports/tests/{id}/?sort=score\|name\|time`, `PATCH /api/answers/{id}/`, графики, `/xlsx/`, `/tickets/?fmt=docx\|pdf` |
| `Results.tsx` | `/results` | `GET /api/reports/results/` с фильтрами |
| `PrintTickets.tsx` | `/print` | `GET /api/reports/tests/{id}/tickets/?fmt=docx\|pdf` |
| `Directories.tsx` | `/directories` | CRUD `/api/universities/`, `/directions/`, `/subjects/`, `/groups/`, `/students/`, `/ticket-templates/` и вставка ФИО `POST /api/groups/{id}/students/` |
| `Settings.tsx` | `/settings` | `GET/PUT /api/auth/settings/`, `POST /api/auth/change-password/` |

### Мастер создания теста

Вуз → Направление → Предмет → Группа → Шаблон → Загрузка .docx → Настройки → Запуск.

- На шаге 1 создаётся черновик (`POST /api/tests/`) со значениями по умолчанию из настроек.
  Дальше каждый шаг сохраняет его через `PATCH /api/tests/{id}/` вместе с `wizard_step`.
  Черновик можно продолжить из «Мои тесты».
- Вуз и направление — не поля теста. Мастер хранит их в localStorage и восстанавливает по группе.
- Группа: выбор или создание, вставка студентов столбиком (`POST /api/groups/{id}/students/`).
- Загрузка .docx: образец `GET /api/tests/sample-docx/`, файл `POST /api/tests/{id}/upload-docx/`.
  Ошибки разбора из поля `errors` показываются списком.
- Запуск: `POST /api/tests/{id}/launch/` → ссылка и QR-код.

## Остальное

| Путь | Что внутри |
|---|---|
| `src/api/` | HTTP-клиент с JWT, все эндпоинты преподавателя, типы ответов. `/api/t/` не используется |
| `src/auth/` | Контекст входа, защита роутов |
| `src/components/ui.tsx` | Кнопки, поля, карточки, модальное окно, таблица, вкладки |
| `src/pages/StudentPage.tsx` | Заглушка страницы студента (`/t/:code`) |
