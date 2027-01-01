import { useMemo, useState } from 'react'
import { useBackButton } from '../../app/back'
import { vault } from '../../app/vault'
import { studentErrorText, StudentApiError, type PublicStudent, type StartResponse, type StudentApi, type TestInfo } from '../../api/student'
import { Button, ErrorBox, Input, cx } from '../../components/ui'
import { Dialog, Panel, Screen, TestHeader, plural } from './common'

/** §4.1: вуз, предмет, группа → выбор себя из списка → правила → «Начать тест». */
export function EntryScreen({
  code,
  api,
  info,
  initialError,
  onStarted,
  onClosed,
}: {
  code: string
  api: StudentApi
  info: TestInfo
  initialError?: string
  onStarted: (start: StartResponse) => void
  onClosed: () => void
}) {
  const [students, setStudents] = useState<PublicStudent[]>(info.students)
  const [selected, setSelected] = useState<number | null>(null)
  const [filter, setFilter] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(initialError ?? null)

  useBackButton(() => setConfirm(false), confirm)

  // Если ответ на «Начать» потерялся в сети, сервер уже считает студента начавшим.
  // Его же с этого телефона выбрать можно: сервер вернёт ту же попытку.
  const startedKey = `exam.student.${code}.starting`
  const blocked = (s: PublicStudent) => s.taken && String(s.id) !== vault.get(startedKey)

  const visible = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return f ? students.filter((s) => s.full_name.toLowerCase().includes(f)) : students
  }, [students, filter])

  const chosen = students.find((s) => s.id === selected) ?? null

  async function start() {
    if (!chosen) return
    setConfirm(false)
    setBusy(true)
    setError(null)
    vault.set(startedKey, String(chosen.id))
    try {
      onStarted(await api.start(chosen.id))
    } catch (e) {
      if (e instanceof StudentApiError && e.isClosed) return onClosed()
      setError(studentErrorText(e))
      if (e instanceof StudentApiError && !e.isNetwork) vault.remove(startedKey)
      if (e instanceof StudentApiError && e.code === 'already_started') {
        setStudents((list) => list.map((s) => (s.id === chosen.id ? { ...s, taken: true } : s)))
        setSelected(null)
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setBusy(false)
    }
  }

  const minutes = info.duration_minutes
  const blurLimit = info.blur_limit

  return (
    <Screen className="space-y-3 pb-28">
      <TestHeader info={info} />
      <ErrorBox error={error} />

      <Panel>
        <h2 className="mb-2 font-semibold text-slate-900">Правила</h2>
        <ul className="list-disc space-y-1 pl-5 text-slate-700">
          <li>
            Время на тест: <b>{minutes} {plural(minutes, 'минута', 'минуты', 'минут')}</b>
          </li>
          <li>
            Вопросов: <b>{info.questions_count}</b>
          </li>
          <li>Тест можно пройти только один раз.</li>
          <li>Ответы сохраняются после каждого вопроса.</li>
          <li className="font-medium text-red-700">
            Сворачивать тест и переключаться на другие приложения нельзя.
            {blurLimit > 0 && ` После ${blurLimit}-го сворачивания тест завершится.`}
          </li>
        </ul>
      </Panel>

      <Panel>
        <h2 className="mb-2 font-semibold text-slate-900">Выберите себя из списка</h2>
        {students.length > 8 && (
          <Input
            type="search"
            placeholder="Поиск по фамилии"
            autoComplete="off"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="mb-2 py-2.5 text-base"
          />
        )}
        <ul className="divide-y divide-slate-100">
          {visible.map((s) => {
            const isSel = s.id === selected
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={blocked(s)}
                  aria-pressed={isSel}
                  onClick={() => {
                    setSelected(s.id)
                    setError(null)
                  }}
                  className={cx(
                    'flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left',
                    isSel ? 'font-semibold text-indigo-700' : 'text-slate-800',
                    blocked(s) && 'cursor-not-allowed text-slate-400',
                  )}
                >
                  <span
                    className={cx(
                      'size-5 shrink-0 rounded-full border-2',
                      isSel ? 'border-indigo-600 bg-indigo-600 shadow-[inset_0_0_0_3px_white]' : 'border-slate-300',
                      blocked(s) && 'border-slate-200 bg-slate-200',
                    )}
                  />
                  <span className="flex-1">{s.full_name}</span>
                  {s.taken && <span className="text-xs text-slate-400">уже начал</span>}
                </button>
              </li>
            )
          })}
          {visible.length === 0 && <li className="py-3 text-sm text-slate-500">Никого не найдено</li>}
        </ul>
      </Panel>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-xl">
          <Button
            className="w-full py-3 text-base"
            disabled={!chosen}
            busy={busy}
            onClick={() => setConfirm(true)}
          >
            Начать тест
          </Button>
        </div>
      </div>

      <Dialog
        open={confirm && !!chosen}
        title="Начать тест?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Отмена
            </Button>
            <Button onClick={start}>Начать</Button>
          </>
        }
      >
        <b>{chosen?.full_name}</b>
        {'\n\n'}После начала таймер не остановится, а выбрать другого студента будет нельзя.
      </Dialog>
    </Screen>
  )
}
