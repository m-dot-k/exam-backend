/**
 * Клиент страницы студента /t/:code (apps/attempts/views.py, секция «Студент»).
 *
 * Отдельно от client.ts: здесь нет JWT. Попытка определяется заголовком X-Attempt-Token
 * (токен из ответа /start/). Устройство: на сайте — cookie exam_device, в приложении —
 * заголовок X-Device-Id (без cookie).
 */

import { API_URL, REQUEST_TIMEOUT_MS, isApp } from '../app/config'
import { deviceId } from '../app/device'
import { vault } from '../app/vault'

// ---------------------------------------------------------------- типы (attempts/serializers.py)

export type QuestionType = 'single' | 'multiple' | 'open'

export type AttemptStatus =
  | 'in_progress'
  | 'finished'
  | 'finished_blur'
  | 'finished_timeout'
  | 'closed'

export interface PublicStudent {
  id: number
  full_name: string
  /** Уже начал тест — выбрать нельзя */
  taken: boolean
}

export interface TestInfo {
  university: string
  subject: string
  group: string
  questions_count: number
  duration_minutes: number
  /** 0 — без автозавершения за сворачивание */
  blur_limit: number
  students: PublicStudent[]
}

export interface AttemptState {
  status: AttemptStatus
  student: string
  /** Считается на сервере; таймер страницы идёт только от него */
  seconds_left: number
  total: number
  answered_positions: number[]
  blur_count: number
  blur_limit: number
}

export interface StartResponse extends AttemptState {
  attempt_token: string
}

export interface StudentOption {
  id: number
  letter: string
  text: string
}

export interface SavedAnswer {
  option_ids: number[]
  text: string
}

export interface StudentQuestion {
  id: number
  /** Номер вопроса у этого студента, с 1 */
  position: number
  text: string
  image: string | null
  type: QuestionType
  options: StudentOption[]
  answer: SavedAnswer
}

export type AnswerBody = { option_ids: number[] } | { text: string }

export interface BlurResponse {
  action: 'warn' | 'finished'
  blur_count: number
}

export interface AttemptResult {
  status: AttemptStatus
  answered: number
  total: number
  graded: boolean
  correct_count: number | null
  /** DecimalField: может прийти строкой "72.00" */
  score: string | number | null
  /** Есть спорные ответы — часть проверит преподаватель */
  preliminary: boolean
}

// ---------------------------------------------------------------- ошибки

/**
 * code из {"detail", "code"}: already_started | device_used | ip_used | attempt_finished |
 * no_attempt | bad_answer | attempt_in_progress | test_closed | unknown_student | bad_position.
 * Свои: network — нет связи; closed — ответ 410 (тест закрыт, у него code может не быть).
 */
export class StudentApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, detail: string) {
    super(detail || `Ошибка сервера (${status})`)
    this.status = status
    this.code = code
  }

  get isClosed() {
    return this.status === 410
  }
  get isNetwork() {
    return this.code === 'network'
  }
}

const ERROR_TEXT: Record<string, string> = {
  already_started: 'Вы уже начинали этот тест. Повторная попытка не засчитывается.',
  device_used: 'С этого телефона тест уже пройден. Обратитесь к преподавателю.',
  ip_used: 'С этого IP-адреса тест уже пройден. Обратитесь к преподавателю.',
  attempt_finished: 'Тест уже завершён.',
  no_attempt: 'Попытка не найдена. Выберите себя в списке ещё раз.',
  bad_answer: 'Ответ не принят. Проверьте выбранные варианты.',
  network: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
}

/** Понятный студенту текст ошибки. */
export function studentErrorText(error: unknown): string {
  if (error instanceof StudentApiError) {
    if (error.isClosed) return 'Тест закрыт преподавателем.'
    if (error.status === 429) return 'Слишком много запросов. Подождите несколько секунд.'
    return error.message || ERROR_TEXT[error.code] || 'Произошла ошибка. Попробуйте ещё раз.'
  }
  return error instanceof Error ? error.message : String(error)
}

function parseError(status: number, data: unknown): StudentApiError {
  let detail = ''
  let code = ''
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const d = data as { detail?: unknown; code?: unknown }
    if (typeof d.detail === 'string') detail = d.detail
    if (typeof d.code === 'string') code = d.code
  } else if (Array.isArray(data) && typeof data[0] === 'string') {
    detail = data[0] // ValidationError (410 TestClosed) приходит списком строк
  } else if (typeof data === 'string') {
    detail = data
  }
  if (!detail && code) detail = ERROR_TEXT[code] ?? ''
  return new StudentApiError(status, code || (status === 410 ? 'closed' : ''), detail)
}

// ---------------------------------------------------------------- токен попытки

const tokenKey = (code: string) => `exam.student.${code}.token`

export const attemptToken = {
  get: (code: string) => vault.get(tokenKey(code)),
  set: (code: string, token: string) => vault.set(tokenKey(code), token),
  clear: (code: string) => vault.remove(tokenKey(code)),
}

// ---------------------------------------------------------------- запросы

interface CallOptions {
  method?: 'GET' | 'POST' | 'PUT'
  body?: unknown
  withToken?: boolean
  /** Запрос переживёт сворачивание/закрытие страницы (blur, последний ответ) */
  keepalive?: boolean
}

async function call<T>(code: string, path: string, options: CallOptions = {}): Promise<T> {
  const { method = 'GET', body, withToken = true, keepalive = false } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (withToken) {
    const token = attemptToken.get(code)
    if (token) headers['X-Attempt-Token'] = token
  }

  // приложение не использует cookie: устройство определяется заголовком
  if (isApp) headers['X-Device-Id'] = deviceId()

  let res: Response
  try {
    res = await fetch(`${API_URL}/api/t/${encodeURIComponent(code)}/${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: isApp ? 'omit' : 'include',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
      keepalive,
    })
  } catch {
    throw new StudentApiError(0, 'network', ERROR_TEXT.network)
  }

  const text = await res.text().catch(() => '')
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) throw parseError(res.status, data)
  return data as T
}

export function studentApi(code: string) {
  return {
    /** Страница входа: вуз, предмет, группа, правила, список ФИО с taken */
    info: () => call<TestInfo>(code, '', { withToken: false }),
    /** 201 — новая попытка, 200 — продолжение своей попытки с этого же телефона */
    start: (studentId: number) =>
      call<StartResponse>(code, 'start/', {
        method: 'POST',
        body: { student_id: studentId },
        withToken: false,
      }),
    state: () => call<AttemptState>(code, 'state/'),
    question: (position: number) => call<StudentQuestion>(code, `questions/${position}/`),
    /** Пустой ответ снимает отметку «отвечен». Возвращает состояние попытки. */
    saveAnswer: (position: number, body: AnswerBody, keepalive = false) =>
      call<AttemptState>(code, `answers/${position}/`, { method: 'PUT', body, keepalive }),
    blur: (keepalive = false) => call<BlurResponse>(code, 'blur/', { method: 'POST', keepalive }),
    finish: () => call<AttemptResult>(code, 'finish/', { method: 'POST' }),
    result: () => call<AttemptResult>(code, 'result/'),
  }
}

export type StudentApi = ReturnType<typeof studentApi>
