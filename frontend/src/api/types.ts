/** Типы ответов API преподавателя (по сериализаторам backend). Decimal приходит строкой. */

export type Id = number
export type Decimal = string

// --- accounts ---

export interface Teacher {
  id: Id
  username: string
  full_name: string
}

export interface GradeBounds {
  excellent: number
  good: number
  satisfactory: number
}

export interface TeacherSettings {
  default_duration_minutes: number
  default_questions_count: number
  default_open_threshold: number
  grade_bounds: GradeBounds
}

export interface TokenPair {
  access: string
  refresh: string
}

// --- catalog ---

export interface University {
  id: Id
  name: string
  faculty: string
  department: string
  head_full_name: string
  logo: string | null
  header_template: string | null
}

export interface Direction {
  id: Id
  university: Id
  code: string
  name: string
}

export interface Subject {
  id: Id
  name: string
}

export interface Group {
  id: Id
  university: Id
  direction: Id | null
  name: string
  academic_year: string
  students_count: number
}

export interface Student {
  id: Id
  group: Id
  full_name: string
}

// --- exams ---

export interface TicketTemplate {
  id: Id
  university: Id
  name: string
  show_approval: boolean
  tickets_per_sheet: 1 | 2
}

export type TestStatus = 'draft' | 'running' | 'closed'
export type IpPolicy = 'mark' | 'block'

export interface Test {
  id: Id
  subject: Id | null
  group: Id | null
  template: Id | null
  questions_count: number
  duration_minutes: number
  shuffle: boolean
  points_per_question: Decimal
  max_score: Decimal | null
  blur_limit: number
  ip_policy: IpPolicy
  status: TestStatus
  wizard_step: number
  link_code: string | null
  exam_date: string | null
  created_at: string
  launched_at: string | null
  closed_at: string | null
  questions_total: number
  tickets_total: number
}

export type QuestionType = 'single' | 'multiple' | 'open'

export interface Option {
  id?: Id
  letter: string
  text: string
  is_correct: boolean
}

export interface OpenKey {
  reference: string
  accepted: string[]
  keyword_groups: string[][]
  threshold: number | null
}

export interface Question {
  id: Id
  test: Id
  ticket: Id | null
  ticket_number: number | null
  number: number
  text: string
  image: string | null
  type: QuestionType
  points: Decimal | null
  options: Option[]
  open_key: OpenKey | null
}

export interface QuestionInput {
  ticket: Id | null
  number: number
  text: string
  type: QuestionType
  points: Decimal | null
  options: Omit<Option, 'id'>[]
  open_key: OpenKey | null
}

export interface ParseReport {
  tickets: number
  questions: number
  with_images: number
  open_questions: number
  errors: { message: string; question: number | null }[]
}

export interface LaunchInfo {
  link: string
  link_code: string
  qr_png_base64: string
}

export type MonitorStatus =
  | 'not_started'
  | 'in_progress'
  | 'finished'
  | 'finished_blur'
  | 'finished_timeout'
  | 'closed'

export interface MonitorRow {
  student_id: Id
  full_name: string
  status: MonitorStatus
  attempt_id: Id | null
  blur_count: number
  answered: number
  ip_conflict: boolean
}

// --- attempts ---

export type AttemptStatus = Exclude<MonitorStatus, 'not_started'>

export interface Attempt {
  id: Id
  test: Id
  student: Id
  student_name: string
  ip: string | null
  started_at: string
  deadline: string
  finished_at: string | null
  status: AttemptStatus
  blur_count: number
  correct_count: number
  score: Decimal
  ip_conflict: boolean
  has_disputed: boolean
  is_annulled: boolean
}

export type ManualVerdict = 'correct' | 'wrong'

// --- reports ---

export type Grade = 'excellent' | 'good' | 'satisfactory' | 'fail'
export type AnswerVerdict = 'pending' | 'correct' | 'wrong' | 'disputed' | 'unanswered'
export type ReportSort = 'score' | 'name' | 'time'

export interface ReportAnswer {
  question_id: Id
  question: string
  type: QuestionType
  answer_id: Id | null
  text: string
  selected: string[]
  verdict: AnswerVerdict
  match_percent: number | null
  manually_set: boolean
}

export interface ReportRow {
  student_id: Id
  full_name: string
  attempt_id: Id | null
  correct_count: number
  score: Decimal | number
  duration_seconds: number | null
  blur_count: number
  status: AttemptStatus | 'no_show'
  has_disputed: boolean
  ip_conflict: boolean
  grade?: Grade
  answers?: ReportAnswer[]
}

export interface Report {
  test_id: Id
  university: string
  subject: string
  group: string
  date: string | null
  average_score: Decimal | number
  passed: number
  total: number
  grade_distribution: Record<Grade, number>
  rows: ReportRow[]
}

export type ArchiveFilters = {
  academic_year?: string
  semester?: '1' | '2' | ''
  university?: Id | ''
  subject?: Id | ''
  group?: Id | ''
}
