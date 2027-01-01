/**
 * Эндпоинты кабинета преподавателя (README → «Статус эндпоинтов» → «Преподаватель»).
 * Эндпоинты студента /api/t/ здесь намеренно не используются.
 */
import { api, downloadFile, openFile, type Query } from './client'
import type {
  ArchiveFilters,
  Attempt,
  Direction,
  Group,
  Id,
  LaunchInfo,
  ManualVerdict,
  MonitorRow,
  ParseReport,
  Question,
  QuestionInput,
  Report,
  ReportSort,
  Student,
  Subject,
  Teacher,
  TeacherSettings,
  Test,
  TicketTemplate,
  TokenPair,
  University,
} from './types'

type Body<T> = Partial<T> | FormData

function crud<T>(base: string) {
  return {
    list: (query?: Query) => api<T[]>(base, { query }),
    get: (id: Id) => api<T>(`${base}${id}/`),
    create: (data: Body<T>) => api<T>(base, { method: 'POST', body: data }),
    update: (id: Id, data: Body<T>) => api<T>(`${base}${id}/`, { method: 'PATCH', body: data }),
    remove: (id: Id) => api<void>(`${base}${id}/`, { method: 'DELETE' }),
  }
}

// --- Авторизация и настройки ---

export const authApi = {
  login: (username: string, password: string) =>
    api<TokenPair>('/api/auth/login/', {
      method: 'POST',
      body: { username, password },
      auth: false,
    }),
  me: () => api<Teacher>('/api/auth/me/'),
  changePassword: (old_password: string, new_password: string) =>
    api<void>('/api/auth/change-password/', {
      method: 'POST',
      body: { old_password, new_password },
    }),
  getSettings: () => api<TeacherSettings>('/api/auth/settings/'),
  saveSettings: (data: TeacherSettings) =>
    api<TeacherSettings>('/api/auth/settings/', { method: 'PUT', body: data }),
}

// --- Справочники ---

export const universitiesApi = crud<University>('/api/universities/')
export const directionsApi = crud<Direction>('/api/directions/')
export const subjectsApi = crud<Subject>('/api/subjects/')
export const studentsApi = crud<Student>('/api/students/')
export const ticketTemplatesApi = crud<TicketTemplate>('/api/ticket-templates/')

export const groupsApi = {
  ...crud<Group>('/api/groups/'),
  students: (id: Id) => api<Student[]>(`/api/groups/${id}/students/`),
  /** ФИО столбиком: одна строка — один студент. Возвращает весь список группы. */
  addStudents: (id: Id, text: string) =>
    api<Student[]>(`/api/groups/${id}/students/`, { method: 'POST', body: { text } }),
}

// --- Тесты ---

export const testsApi = {
  ...crud<Test>('/api/tests/'),
  launch: (id: Id) => api<LaunchInfo>(`/api/tests/${id}/launch/`, { method: 'POST' }),
  link: (id: Id) => api<LaunchInfo>(`/api/tests/${id}/link/`),
  close: (id: Id) => api<Test>(`/api/tests/${id}/close/`, { method: 'POST' }),
  copy: (id: Id, group?: Id | null) =>
    api<Test>(`/api/tests/${id}/copy/`, { method: 'POST', body: group ? { group } : {} }),
  monitor: (id: Id) => api<MonitorRow[]>(`/api/tests/${id}/monitor/`),
  downloadSampleDocx: () => downloadFile('/api/tests/sample-docx/', undefined, 'sample.docx'),
  uploadDocx: (id: Id, file: File, replace: boolean) => {
    const form = new FormData()
    form.append('file', file)
    form.append('replace', String(replace))
    return api<ParseReport>(`/api/tests/${id}/upload-docx/`, { method: 'POST', body: form })
  },
}

export const questionsApi = {
  list: (testId: Id) => api<Question[]>(`/api/tests/${testId}/questions/`),
  create: (testId: Id, data: QuestionInput) =>
    api<Question>(`/api/tests/${testId}/questions/`, { method: 'POST', body: data }),
  update: (testId: Id, id: Id, data: Partial<QuestionInput>) =>
    api<Question>(`/api/tests/${testId}/questions/${id}/`, { method: 'PATCH', body: data }),
  uploadImage: (testId: Id, id: Id, image: File) => {
    const form = new FormData()
    form.append('image', image)
    return api<Question>(`/api/tests/${testId}/questions/${id}/`, { method: 'PATCH', body: form })
  },
  removeImage: (testId: Id, id: Id) =>
    api<Question>(`/api/tests/${testId}/questions/${id}/`, { method: 'PATCH', body: { image: null } }),
  remove: (testId: Id, id: Id) =>
    api<void>(`/api/tests/${testId}/questions/${id}/`, { method: 'DELETE' }),
}

// --- Попытки и ответы ---

export const attemptsApi = {
  list: (testId: Id) => api<Attempt[]>('/api/attempts/', { query: { test: testId } }),
  allowRetake: (id: Id) => api<Attempt>(`/api/attempts/${id}/allow-retake/`, { method: 'POST' }),
}

export const answersApi = {
  setVerdict: (id: Id, verdict: ManualVerdict) =>
    api<{ id: Id; verdict: ManualVerdict }>(`/api/answers/${id}/`, {
      method: 'PATCH',
      body: { verdict },
    }),
}

// --- Отчёты ---

export const reportsApi = {
  test: (id: Id, sort: ReportSort = 'score') =>
    api<Report>(`/api/reports/tests/${id}/`, { query: { sort } }),
  downloadXlsx: (id: Id, sort: ReportSort = 'score') =>
    downloadFile(`/api/reports/tests/${id}/xlsx/`, { sort }, `results-${id}.xlsx`),
  downloadTicketsDocx: (id: Id) =>
    downloadFile(`/api/reports/tests/${id}/tickets/`, { fmt: 'docx' }, `tickets-${id}.docx`),
  openTicketsPdf: (id: Id) => openFile(`/api/reports/tests/${id}/tickets/`, { fmt: 'pdf' }),
  results: (filters: ArchiveFilters) =>
    api<Report[]>('/api/reports/results/', { query: { ...filters } }),
}
