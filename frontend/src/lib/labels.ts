import type {
  AnswerVerdict,
  Grade,
  IpPolicy,
  MonitorStatus,
  QuestionType,
  ReportRow,
  TestStatus,
} from '../api/types'

export type Tone = 'gray' | 'green' | 'blue' | 'amber' | 'red' | 'violet'

export const testStatus: Record<TestStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Черновик', tone: 'gray' },
  running: { label: 'Идёт', tone: 'green' },
  closed: { label: 'Закрыт', tone: 'blue' },
}

export const attemptStatus: Record<MonitorStatus | ReportRow['status'], { label: string; tone: Tone }> = {
  not_started: { label: 'Не начинал', tone: 'gray' },
  no_show: { label: 'Не явился', tone: 'gray' },
  in_progress: { label: 'Проходит', tone: 'blue' },
  finished: { label: 'Завершил', tone: 'green' },
  finished_blur: { label: 'Завершён за сворачивание', tone: 'red' },
  finished_timeout: { label: 'Время вышло', tone: 'amber' },
  closed: { label: 'Закрыт преподавателем', tone: 'violet' },
}

export const grades: Record<Grade, { label: string; tone: Tone }> = {
  excellent: { label: 'Отлично', tone: 'green' },
  good: { label: 'Хорошо', tone: 'blue' },
  satisfactory: { label: 'Удовлетворительно', tone: 'amber' },
  fail: { label: 'Неудовлетворительно', tone: 'red' },
}

export const verdicts: Record<AnswerVerdict, { label: string; tone: Tone }> = {
  pending: { label: 'Не проверен', tone: 'gray' },
  correct: { label: 'Верно', tone: 'green' },
  wrong: { label: 'Неверно', tone: 'red' },
  disputed: { label: 'Спорно', tone: 'amber' },
  unanswered: { label: 'Нет ответа', tone: 'gray' },
}

export const questionTypes: Record<QuestionType, string> = {
  single: 'Один вариант',
  multiple: 'Несколько вариантов',
  open: 'Открытый',
}

export const ipPolicies: Record<IpPolicy, string> = {
  mark: 'Помечать совпадение IP',
  block: 'Блокировать повтор с того же IP',
}
