/**
 * Страница прохождения теста студентом (/t/:code), §4 ТЗ.
 *
 * Вход (выбор ФИО) → вопросы с таймером → результат. Токен попытки — в localStorage,
 * поэтому после перезагрузки страница вызывает /state/ и продолжает с того же места.
 * Части экрана — в pages/student/, запросы — в api/student.ts.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import {
  attemptToken,
  studentApi,
  studentErrorText,
  StudentApiError,
  type AttemptResult,
  type AttemptState,
  type StartResponse,
  type TestInfo,
} from '../api/student'
import { activeAttempt } from '../app/activeAttempt'
import { useBackButton } from '../app/back'
import { isApp } from '../app/config'
import { CenterLoading, MessageScreen } from './student/common'
import { EntryScreen } from './student/EntryScreen'
import { ResultScreen } from './student/ResultScreen'
import { TestScreen, reasonFromStatus, type FinishReason } from './student/TestScreen'

type Phase =
  | { kind: 'loading'; text: string }
  | { kind: 'entry'; error?: string }
  | { kind: 'test'; state: AttemptState }
  | { kind: 'result'; result: AttemptResult | null; reason: FinishReason }
  | { kind: 'closed' }
  | { kind: 'not_found' }
  | { kind: 'error'; text: string; retry: () => void }

export function StudentPage() {
  const { code = '' } = useParams()
  const api = useMemo(() => studentApi(code), [code])
  const [info, setInfo] = useState<TestInfo | null>(null)
  const [student, setStudent] = useState<string>()
  const [phase, setPhase] = useState<Phase>({ kind: 'loading', text: 'Загрузка теста…' })

  const loadEntry = useCallback(
    async (error?: string) => {
      setPhase({ kind: 'loading', text: 'Загрузка теста…' })
      try {
        setInfo(await api.info())
        setPhase({ kind: 'entry', error })
      } catch (e) {
        if (e instanceof StudentApiError && e.isClosed) return setPhase({ kind: 'closed' })
        if (e instanceof StudentApiError && e.status === 404) return setPhase({ kind: 'not_found' })
        setPhase({ kind: 'error', text: studentErrorText(e), retry: () => void loadEntry(error) })
      }
    },
    [api],
  )

  const resume = useCallback(async () => {
    setPhase({ kind: 'loading', text: 'Восстанавливаем тест…' })
    try {
      const state = await api.state()
      setStudent(state.student)
      api.info().then(setInfo, () => {})
      if (state.status === 'in_progress') return setPhase({ kind: 'test', state })
      const result = await api.result()
      setPhase({ kind: 'result', result, reason: reasonFromStatus(result.status, 'manual') })
    } catch (e) {
      if (e instanceof StudentApiError && e.isClosed) return setPhase({ kind: 'closed' })
      if (e instanceof StudentApiError && (e.code === 'no_attempt' || e.status === 404)) {
        attemptToken.clear(code)
        return void loadEntry()
      }
      setPhase({ kind: 'error', text: studentErrorText(e), retry: () => void resume() })
    }
  }, [api, code, loadEntry])

  useEffect(() => {
    if (!code) return setPhase({ kind: 'not_found' })
    if (attemptToken.get(code)) void resume()
    else void loadEntry()
  }, [code, resume, loadEntry])

  useEffect(() => {
    document.title = info?.subject ? `${info.subject} — экзамен` : 'Экзамен'
  }, [info])

  // незавершённый тест приложение откроет само после перезапуска
  useEffect(() => {
    if (phase.kind === 'test') activeAttempt.set(code)
    else if (['entry', 'result', 'closed', 'not_found'].includes(phase.kind) && activeAttempt.get() === code)
      activeAttempt.clear()
  }, [phase.kind, code])

  const navigate = useNavigate()
  const leave = () => navigate('/student')
  // во время теста кнопку «Назад» обрабатывает TestScreen
  useBackButton(leave, phase.kind !== 'test')

  function onStarted(start: StartResponse) {
    attemptToken.set(code, start.attempt_token)
    setStudent(start.student)
    if (start.status === 'in_progress') setPhase({ kind: 'test', state: start })
    else void resume()
  }

  const screen = renderPhase()
  if (!isApp || phase.kind === 'test') return screen
  return (
    <>
      <div className="mx-auto max-w-xl px-4 pt-2">
        <button type="button" onClick={leave} className="text-sm text-indigo-600">
          ← Другой тест
        </button>
      </div>
      {screen}
    </>
  )

  function renderPhase() {
  switch (phase.kind) {
    case 'loading':
      return <CenterLoading text={phase.text} />
    case 'entry':
      return info ? (
        <EntryScreen
          code={code}
          api={api}
          info={info}
          initialError={phase.error}
          onStarted={onStarted}
          onClosed={() => setPhase({ kind: 'closed' })}
        />
      ) : (
        <CenterLoading />
      )
    case 'test':
      return (
        <TestScreen
          code={code}
          api={api}
          initialState={phase.state}
          onFinished={(result, reason) => setPhase({ kind: 'result', result, reason })}
          onClosed={() => setPhase({ kind: 'closed' })}
          onLost={() => {
            attemptToken.clear(code)
            void loadEntry('Попытка не найдена. Выберите себя в списке ещё раз.')
          }}
        />
      )
    case 'result':
      return <ResultScreen info={info} student={student} result={phase.result} reason={phase.reason} />
    case 'closed':
      return (
        <MessageScreen
          title="Тест закрыт"
          text="Преподаватель закрыл тест, ссылка больше не работает. Если вы успели ответить — ответы сохранены."
        />
      )
    case 'not_found':
      return (
        <MessageScreen title="Тест не найден" text="Проверьте ссылку или попросите её у преподавателя ещё раз." />
      )
    case 'error':
      return <MessageScreen title="Ошибка" tone="red" text={phase.text} action={{ label: 'Повторить', onClick: phase.retry }} />
  }
  }
}
