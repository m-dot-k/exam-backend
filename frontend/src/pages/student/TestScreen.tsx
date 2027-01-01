import { useEffect, useMemo, useReducer, useRef, useState, type SyntheticEvent } from 'react'
import {
  StudentApiError,
  studentErrorText,
  type AnswerBody,
  type AttemptResult,
  type AttemptState,
  type AttemptStatus,
  type StudentApi,
  type StudentQuestion,
} from '../../api/student'
import { useBackButton } from '../../app/back'
import { onVisibilityChange } from '../../app/lifecycle'
import { Button, Spinner, Textarea, cx } from '../../components/ui'
import { Dialog, ImageZoom, formatTimer, plural } from './common'

export type FinishReason = 'manual' | 'time' | 'blur'

const WARN_5_MIN = 300
const WARN_2_MIN = 120
const SYNC_MS = 30_000 // сверка с сервером
const RETRY_MS = 5_000 // повтор неотправленных ответов
const TEXT_SAVE_MS = 1_500 // автосохранение открытого ответа после ввода

type BlurOutcome =
  | { kind: 'warn'; count: number }
  | { kind: 'finished' }
  | { kind: 'closed' }
  | { kind: 'lost' }
  | { kind: 'error' }

type DialogKind = 'warn5' | 'warn2' | 'blur' | 'finish' | 'leave'

function hasAnswer(a: AnswerBody | undefined) {
  if (!a) return false
  return 'option_ids' in a ? a.option_ids.length > 0 : a.text.trim() !== ''
}

function fromSaved(q: StudentQuestion): AnswerBody {
  return q.type === 'open' ? { text: q.answer.text } : { option_ids: q.answer.option_ids }
}

export function reasonFromStatus(status: AttemptStatus, fallback: FinishReason): FinishReason {
  if (status === 'finished_blur') return 'blur'
  if (status === 'finished_timeout') return 'time'
  return fallback
}

function classifyBlurError(e: unknown): BlurOutcome {
  if (e instanceof StudentApiError) {
    if (e.isClosed) return { kind: 'closed' }
    if (e.code === 'attempt_finished') return { kind: 'finished' }
    if (e.code === 'no_attempt') return { kind: 'lost' }
  }
  return { kind: 'error' }
}

/** Локальные данные попытки: неотправленные ответы, текущий вопрос, показанные предупреждения. */
function localStore(code: string) {
  const prefix = `exam.student.${code}.`
  return {
    get: (k: string) => {
      try {
        return localStorage.getItem(prefix + k)
      } catch {
        return null
      }
    },
    set: (k: string, v: string) => {
      try {
        localStorage.setItem(prefix + k, v)
      } catch {
        /* приватный режим */
      }
    },
    remove: (k: string) => {
      try {
        localStorage.removeItem(prefix + k)
      } catch {
        /* */
      }
    },
    clear: () => {
      for (const k of ['dirty', 'current', 'warn5', 'warn2', 'blur']) {
        try {
          localStorage.removeItem(prefix + k)
        } catch {
          /* */
        }
      }
    },
  }
}

/** Блокирует копирование/выделение/контекстное меню везде, кроме поля ответа. */
function blockCopy(e: SyntheticEvent) {
  const t = e.target as HTMLElement
  if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') return
  e.preventDefault()
}

export function TestScreen({
  code,
  api,
  initialState,
  onFinished,
  onClosed,
  onLost,
}: {
  code: string
  api: StudentApi
  initialState: AttemptState
  onFinished: (result: AttemptResult | null, reason: FinishReason) => void
  onClosed: () => void
  onLost: () => void
}) {
  const store = useMemo(() => localStore(code), [code])
  const total = Math.max(1, initialState.total)
  const blurLimit = initialState.blur_limit

  // --- состояние ---
  const [current, setCurrent] = useState(() => {
    const saved = Number(store.get('current'))
    return saved >= 1 && saved <= total ? saved : 1
  })
  const [questions, setQuestions] = useState<Record<number, StudentQuestion>>({})
  const [qError, setQError] = useState<string | null>(null)
  const [qReload, setQReload] = useState(0)

  const dirtyRef = useRef<Record<number, AnswerBody>>(readDirty())
  const [answers, setAnswers] = useState<Record<number, AnswerBody>>(() => ({ ...dirtyRef.current }))
  const [answeredServer, setAnsweredServer] = useState(() => new Set(initialState.answered_positions))
  const [saving, setSaving] = useState<Record<number, boolean>>({})
  const [, rerender] = useReducer((x: number) => x + 1, 0)

  const deadlineRef = useRef(Date.now() + initialState.seconds_left * 1000)
  const [now, setNow] = useState(() => Date.now())
  const secondsLeft = Math.max(0, (deadlineRef.current - now) / 1000)

  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const [blurCount, setBlurCount] = useState(initialState.blur_count)
  const [toast, setToast] = useState<string | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState<string | null>(null)

  const finishingRef = useRef(false)
  const doneRef = useRef(false) // попытка передана наверх (результат / закрыт / потеряна)
  const lastReasonRef = useRef<FinishReason>('manual')
  const chainsRef = useRef<Record<number, Promise<boolean>>>({})
  const textTimerRef = useRef<number | undefined>(undefined)
  /** Сообщение о сворачивании, отправленное при уходе из теста */
  const pendingBlurRef = useRef<Promise<BlurOutcome> | null>(null)
  const confirmingBlurRef = useRef(false)
  const stripRef = useRef<HTMLDivElement>(null)

  const cb = useRef({ onFinished, onClosed, onLost })
  cb.current = { onFinished, onClosed, onLost }

  function readDirty(): Record<number, AnswerBody> {
    try {
      return JSON.parse(store.get('dirty') ?? '{}') ?? {}
    } catch {
      return {}
    }
  }
  function persistDirty() {
    store.set('dirty', JSON.stringify(dirtyRef.current))
  }

  // --- общие действия (используют только refs, сеттеры и api — безопасны в эффектах) ---

  function active() {
    return !doneRef.current && !finishingRef.current
  }

  function finishedByServer(hint: FinishReason) {
    if (doneRef.current) return
    doneRef.current = true
    store.clear()
    api.result().then(
      (r) => cb.current.onFinished(r, reasonFromStatus(r.status, hint)),
      (e) => (e instanceof StudentApiError && e.isClosed ? cb.current.onClosed() : cb.current.onFinished(null, hint)),
    )
  }

  /** true — ошибка означает конец попытки, экран уже сменён. */
  function handleFatal(e: unknown): boolean {
    if (doneRef.current) return true
    if (!(e instanceof StudentApiError)) return false
    if (e.isClosed) {
      doneRef.current = true
      cb.current.onClosed()
      return true
    }
    if (e.code === 'no_attempt') {
      doneRef.current = true
      store.clear()
      cb.current.onLost()
      return true
    }
    if (e.code === 'attempt_finished') {
      finishedByServer(lastReasonRef.current)
      return true
    }
    return false
  }

  function applyState(st: AttemptState) {
    if (st.status !== 'in_progress') return finishedByServer(lastReasonRef.current)
    deadlineRef.current = Date.now() + st.seconds_left * 1000
    setAnsweredServer(new Set(st.answered_positions))
    setBlurCount(st.blur_count)
  }

  function sync() {
    if (!active()) return
    api.state().then(applyState, (e) => {
      handleFatal(e)
    })
  }

  function addQuestion(q: StudentQuestion) {
    setQuestions((m) => ({ ...m, [q.position]: q }))
    setAnswers((a) => (q.position in a ? a : { ...a, [q.position]: fromSaved(q) }))
  }

  async function doSave(n: number, keepalive: boolean): Promise<boolean> {
    const body = dirtyRef.current[n]
    if (!body) return true
    const sent = JSON.stringify(body)
    setSaving((s) => ({ ...s, [n]: true }))
    try {
      const st = await api.saveAnswer(n, body, keepalive)
      // за время запроса ответ могли изменить — тогда он остаётся «грязным»
      if (JSON.stringify(dirtyRef.current[n]) === sent) {
        const rest = { ...dirtyRef.current }
        delete rest[n]
        dirtyRef.current = rest
        persistDirty()
      }
      applyState(st)
      return true
    } catch (e) {
      if (handleFatal(e)) return false
      if (e instanceof StudentApiError && e.code === 'bad_answer') {
        const rest = { ...dirtyRef.current }
        delete rest[n]
        dirtyRef.current = rest
        persistDirty()
        setToast(studentErrorText(e))
      }
      return false
    } finally {
      setSaving((s) => ({ ...s, [n]: false }))
      rerender()
    }
  }

  /** Сохранения одного вопроса идут строго по очереди. */
  function save(n: number): Promise<boolean> {
    const prev = chainsRef.current[n] ?? Promise.resolve(true)
    const next = prev.then(() => doSave(n, false))
    chainsRef.current[n] = next
    return next
  }

  function flushAll() {
    return Promise.all(Object.keys(dirtyRef.current).map((k) => save(Number(k))))
  }

  /** Страница уходит в фон/закрывается: отправить всё, что есть, с keepalive. */
  function flushKeepalive() {
    for (const k of Object.keys(dirtyRef.current)) void doSave(Number(k), true)
  }

  function setAnswer(n: number, body: AnswerBody, saveNow: boolean) {
    setAnswers((a) => ({ ...a, [n]: body }))
    dirtyRef.current = { ...dirtyRef.current, [n]: body }
    persistDirty()
    rerender()
    if (saveNow) void save(n)
  }

  async function finish(reason: FinishReason) {
    if (!active()) return
    finishingRef.current = true
    lastReasonRef.current = reason
    window.clearTimeout(textTimerRef.current)
    setDialog(null)
    setFinishError(null)
    setFinishing(true)
    await flushAll()
    if (doneRef.current) return
    try {
      const result = await api.finish()
      doneRef.current = true
      store.clear()
      cb.current.onFinished(result, reason)
    } catch (e) {
      if (handleFatal(e)) return
      finishingRef.current = false
      setFinishError(studentErrorText(e))
    }
  }

  function sendBlur(keepalive: boolean): Promise<BlurOutcome> {
    return api.blur(keepalive).then(
      (b): BlurOutcome => (b.action === 'finished' ? { kind: 'finished' } : { kind: 'warn', count: b.blur_count }),
      classifyBlurError,
    )
  }

  /**
   * Сворачивание не подтверждено сервером (пропала сеть, приложение выгрузили из памяти).
   * Сначала проверяем, не засчитано ли оно уже, — чтобы не посчитать дважды.
   */
  async function confirmBlur() {
    const before = store.get('blur')
    if (before === null || confirmingBlurRef.current || doneRef.current) return
    confirmingBlurRef.current = true
    try {
      const st = await api.state()
      if (st.status !== 'in_progress') return finishedByServer('blur')
      onBlurOutcome(st.blur_count > Number(before) ? { kind: 'warn', count: st.blur_count } : await sendBlur(false))
    } catch (e) {
      onBlurOutcome(classifyBlurError(e)) // нет связи — останется до следующей попытки
    } finally {
      confirmingBlurRef.current = false
    }
  }

  function onBlurOutcome(r: BlurOutcome) {
    if (doneRef.current || r.kind === 'error') return
    store.remove('blur')
    switch (r.kind) {
      case 'warn':
        setBlurCount(r.count)
        setDialog('blur')
        sync()
        return
      case 'finished':
        finishedByServer('blur')
        return
      case 'closed':
        doneRef.current = true
        cb.current.onClosed()
        return
      case 'lost':
        doneRef.current = true
        store.clear()
        cb.current.onLost()
        return
    }
  }

  // Эффекты подписываются один раз и зовут свежие версии функций через ref.
  const current_ = { sync, flushAll, flushKeepalive, finish, active, onBlurOutcome, sendBlur, confirmBlur, blurCount }
  const actions = useRef(current_)
  actions.current = current_

  // --- вопросы ---

  useEffect(() => {
    store.set('current', String(current))
    if (questions[current]) return
    let alive = true
    setQError(null)
    api.question(current).then(
      (q) => alive && addQuestion(q),
      (e) => {
        if (!alive || handleFatal(e)) return
        setQError(studentErrorText(e))
      },
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, qReload])

  // подгрузить следующий вопрос заранее — переход без ожидания на медленном интернете
  const currentLoaded = !!questions[current]
  useEffect(() => {
    const next = current + 1
    if (!currentLoaded || next > total || questions[next]) return
    api.question(next).then(addQuestion, () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, currentLoaded])

  // номер текущего вопроса — в центр строки номеров
  useEffect(() => {
    const strip = stripRef.current
    const btn = strip?.querySelector<HTMLElement>(`[data-n="${current}"]`)
    if (strip && btn) strip.scrollLeft = btn.offsetLeft - strip.clientWidth / 2 + btn.clientWidth / 2
  }, [current])

  // --- таймер: только от seconds_left ---

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  const wholeSeconds = Math.ceil(secondsLeft)
  useEffect(() => {
    if (!active()) return
    if (wholeSeconds <= 0) {
      void finish('time')
      return
    }
    if (wholeSeconds <= WARN_2_MIN && !store.get('warn2')) {
      store.set('warn2', '1')
      store.set('warn5', '1')
      setDialog((d) => (d && d !== 'warn5' ? d : 'warn2'))
    } else if (wholeSeconds <= WARN_5_MIN && !store.get('warn5')) {
      store.set('warn5', '1')
      setDialog((d) => d ?? 'warn5')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSeconds])

  // --- сверка с сервером и повтор неотправленного ---

  useEffect(() => {
    const syncId = window.setInterval(() => actions.current.sync(), SYNC_MS)
    const retryId = window.setInterval(() => {
      if (!pendingBlurRef.current) void actions.current.confirmBlur()
      if (Object.keys(dirtyRef.current).length && navigator.onLine !== false && actions.current.active()) {
        void actions.current.flushAll()
      }
    }, RETRY_MS)
    void actions.current.flushAll() // ответы, оставшиеся с прошлой загрузки страницы
    void actions.current.confirmBlur() // и сворачивание, о котором сервер ещё не узнал
    return () => {
      window.clearInterval(syncId)
      window.clearInterval(retryId)
    }
  }, [])

  // --- сворачивание (§4.3) ---

  useEffect(() => {
    // Перезагрузка/закрытие вкладки тоже делает страницу hidden. На Android и компьютере перед
    // этим приходит beforeunload — такое сворачиванием не считаем. iOS Safari его не шлёт.
    let unloading = false

    const onBeforeUnload = () => {
      unloading = true
      actions.current.flushKeepalive()
    }
    const unsubscribe = onVisibilityChange((hidden) => {
      const a = actions.current
      if (hidden) {
        if (unloading || !a.active() || pendingBlurRef.current) return
        window.clearTimeout(textTimerRef.current)
        a.flushKeepalive() // сначала ответы, потом факт сворачивания
        store.set('blur', String(a.blurCount))
        pendingBlurRef.current = a.sendBlur(true)
      } else {
        unloading = false
        const pending = pendingBlurRef.current
        if (!pending) return a.sync()
        pendingBlurRef.current = null
        void pending.then((r) =>
          r.kind === 'error' ? actions.current.confirmBlur() : actions.current.onBlurOutcome(r),
        )
      }
    })
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        unloading = false
        actions.current.sync()
      }
    }
    const onOnline = () => {
      void actions.current.flushAll()
      actions.current.sync()
      setQReload((x) => x + 1) // догрузить вопрос, если не открылся
    }
    const onOffline = () => setToast('Нет интернета. Ответы сохранятся, когда связь вернётся.')

    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      unsubscribe()
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [api, store])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(id)
  }, [toast])

  // --- кнопка «Назад» Android: из теста не выходит, а закрывает окно или предупреждает ---

  useBackButton(() => {
    if (finishing) return
    setDialog((d) => (d ? null : 'leave'))
  })

  // --- навигация ---

  function isAnswered(n: number) {
    return n in answers ? hasAnswer(answers[n]) : answeredServer.has(n)
  }

  function go(n: number) {
    if (n < 1 || n > total || n === current) return
    window.clearTimeout(textTimerRef.current)
    void save(current)
    setCurrent(n)
    window.scrollTo(0, 0)
  }

  function askFinish() {
    window.clearTimeout(textTimerRef.current)
    void save(current)
    setDialog('finish')
  }

  const numbers = Array.from({ length: total }, (_, i) => i + 1)
  const unanswered = numbers.filter((n) => !isAnswered(n))
  const q = questions[current]
  const low = secondsLeft <= WARN_2_MIN
  const isLast = current >= total

  return (
    <div
      className="min-h-dvh select-none [-webkit-touch-callout:none]"
      onCopy={blockCopy}
      onCut={blockCopy}
      onContextMenu={blockCopy}
      onDragStart={blockCopy}
    >
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-xl px-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div
              role="timer"
              aria-label="Осталось времени"
              className={cx(
                'rounded-lg px-2.5 py-0.5 text-2xl font-bold tabular-nums tracking-wide',
                low ? 'bg-red-600 text-white' : 'text-slate-900',
              )}
            >
              {formatTimer(secondsLeft)}
            </div>
            <div className="text-sm text-slate-500">
              Вопрос {current} из {total}
            </div>
            <Button variant="secondary" size="sm" className="py-2 !text-red-700" onClick={askFinish}>
              Завершить
            </Button>
          </div>
          <div
            ref={stripRef}
            role="navigation"
            aria-label="Номера вопросов"
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-2.5 [scrollbar-width:none]"
          >
            {numbers.map((n) => {
              const done = isAnswered(n)
              return (
                <button
                  key={n}
                  type="button"
                  data-n={n}
                  onClick={() => go(n)}
                  aria-label={`Вопрос ${n}${done ? ', отвечен' : ''}`}
                  aria-current={n === current ? 'step' : undefined}
                  className={cx(
                    'relative size-10 shrink-0 rounded-lg text-sm font-semibold',
                    done ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300' : 'bg-white text-slate-700 ring-1 ring-slate-300',
                    n === current && '!ring-2 !ring-indigo-600',
                  )}
                >
                  {n}
                  {dirtyRef.current[n] && (
                    <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-500" title="Не отправлен" />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-3 pb-28 pt-3">
        {qError ? (
          <div className="rounded-xl bg-white p-5 text-center shadow-sm ring-1 ring-slate-200">
            <p className="text-red-700">{qError}</p>
            <Button variant="secondary" className="mt-4" onClick={() => setQReload((x) => x + 1)}>
              Повторить
            </Button>
          </div>
        ) : !q ? (
          <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
            <Spinner /> Загрузка вопроса…
          </div>
        ) : (
          <QuestionCard
            key={q.position}
            question={q}
            answer={answers[q.position]}
            saving={!!saving[q.position]}
            dirty={!!dirtyRef.current[q.position]}
            answered={isAnswered(q.position)}
            onZoom={setZoom}
            onChoose={(body) => setAnswer(q.position, body, true)}
            onType={(text) => {
              setAnswer(q.position, { text }, false)
              window.clearTimeout(textTimerRef.current)
              textTimerRef.current = window.setTimeout(() => void save(q.position), TEXT_SAVE_MS)
            }}
            onTextBlur={() => {
              window.clearTimeout(textTimerRef.current)
              void save(q.position)
            }}
          />
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5">
        <div className="mx-auto flex max-w-xl gap-2 px-3">
          <Button variant="secondary" className="flex-1 py-3 text-base" disabled={current <= 1} onClick={() => go(current - 1)}>
            Назад
          </Button>
          {isLast ? (
            <Button variant="danger" className="flex-1 py-3 text-base" onClick={askFinish}>
              Завершить
            </Button>
          ) : (
            <Button className="flex-1 py-3 text-base" onClick={() => go(current + 1)}>
              Далее
            </Button>
          )}
        </div>
      </footer>

      {/* --- окна --- */}

      <Dialog
        open={dialog === 'finish'}
        title="Завершить тест?"
        tone={unanswered.length ? 'warn' : 'default'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Вернуться
            </Button>
            <Button variant="danger" onClick={() => void finish('manual')}>
              Завершить
            </Button>
          </>
        }
      >
        {unanswered.length
          ? `Нет ответа на ${plural(unanswered.length, 'вопрос', 'вопросы', 'вопросы')} № ${unanswered.join(', ')}.\n`
          : 'Все вопросы отвечены.\n'}
        После завершения изменить ответы будет нельзя.
      </Dialog>

      <Dialog
        open={dialog === 'leave'}
        title="Идёт тест"
        tone="warn"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Остаться
            </Button>
            <Button variant="danger" onClick={askFinish}>
              Завершить тест
            </Button>
          </>
        }
      >
        Выйти из теста нельзя: таймер продолжает идти.
      </Dialog>

      <Dialog
        open={dialog === 'blur'}
        title="Внимание!"
        tone="warn"
        actions={<Button onClick={() => setDialog(null)}>Понятно</Button>}
      >
        {'Вы свернули тест. '}
        {blurLimit <= 0
          ? 'Это записано в отчёт преподавателю.'
          : blurLimit - blurCount <= 1
            ? 'При следующем сворачивании тест будет завершён.'
            : `Тест завершится после ещё ${blurLimit - blurCount} ${plural(blurLimit - blurCount, 'сворачивания', 'сворачиваний', 'сворачиваний')}.`}
      </Dialog>

      <Dialog
        open={dialog === 'warn5'}
        title="Осталось 5 минут"
        tone="warn"
        actions={<Button onClick={() => setDialog(null)}>Понятно</Button>}
      >
        Когда время выйдет, ответы отправятся автоматически.
      </Dialog>

      <Dialog
        open={dialog === 'warn2'}
        title="Осталось 2 минуты"
        tone="danger"
        actions={<Button onClick={() => setDialog(null)}>Понятно</Button>}
      >
        Проверьте ответы и завершите тест. Когда время выйдет, ответы отправятся автоматически.
      </Dialog>

      {finishing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/90 p-6">
          {finishError ? (
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-xl ring-1 ring-slate-200">
              <p className="text-red-700">{finishError}</p>
              <p className="mt-2 text-sm text-slate-500">Ответы сохранены на телефоне и будут отправлены.</p>
              <Button className="mt-4 w-full py-3 text-base" onClick={() => void finish(lastReasonRef.current)}>
                Повторить отправку
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-slate-600">
              <Spinner className="size-7 text-indigo-600" />
              {lastReasonRef.current === 'time' ? 'Время вышло. Отправляем ответы…' : 'Отправляем ответы…'}
            </div>
          )}
        </div>
      )}

      <ImageZoom src={zoom} onClose={() => setZoom(null)} />

      {toast && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-xl rounded-xl bg-slate-800 px-4 py-3 text-sm text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- один вопрос

function QuestionCard({
  question: q,
  answer,
  saving,
  dirty,
  answered,
  onZoom,
  onChoose,
  onType,
  onTextBlur,
}: {
  question: StudentQuestion
  answer: AnswerBody | undefined
  saving: boolean
  dirty: boolean
  answered: boolean
  onZoom: (src: string) => void
  onChoose: (body: AnswerBody) => void
  onType: (text: string) => void
  onTextBlur: () => void
}) {
  const selected = answer && 'option_ids' in answer ? answer.option_ids : []
  const text = answer && 'text' in answer ? answer.text : ''
  const multi = q.type === 'multiple'

  function toggle(id: number) {
    if (!multi) return onChoose({ option_ids: [id] })
    onChoose({
      option_ids: selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id],
    })
  }

  let status = ''
  if (saving) status = 'Сохранение…'
  else if (dirty)
    status = navigator.onLine === false ? 'Нет интернета — ответ отправится, когда появится связь' : 'Ответ ещё не сохранён'
  else if (answered) status = '✓ Ответ сохранён'

  return (
    <article className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <p className="text-xs text-slate-500">
        {q.type === 'single'
          ? 'Выберите один вариант'
          : multi
            ? 'Выберите один или несколько вариантов'
            : 'Впишите ответ'}
      </p>
      <p className="mt-2 whitespace-pre-wrap break-words text-[17px] leading-snug text-slate-900">{q.text}</p>

      {q.image && (
        <>
          <img
            src={q.image}
            alt="Изображение к вопросу"
            loading="lazy"
            onClick={() => onZoom(q.image!)}
            className="mx-auto mt-3 max-h-80 max-w-full cursor-zoom-in rounded-lg ring-1 ring-slate-200"
          />
          <p className="mt-1 text-center text-xs text-slate-500">Нажмите на картинку, чтобы увеличить</p>
        </>
      )}

      <div className="mt-4">
        {q.type === 'open' ? (
          <Textarea
            value={text}
            placeholder="Ваш ответ"
            rows={5}
            maxLength={4000}
            autoComplete="off"
            spellCheck={false}
            className="min-h-36 select-text py-3 text-base"
            onChange={(e) => onType(e.target.value)}
            onBlur={onTextBlur}
          />
        ) : (
          <div role={multi ? 'group' : 'radiogroup'} className="flex flex-col gap-2">
            {q.options.map((o) => {
              const on = selected.includes(o.id)
              return (
                <button
                  key={o.id}
                  type="button"
                  role={multi ? 'checkbox' : 'radio'}
                  aria-checked={on}
                  onClick={() => toggle(o.id)}
                  className={cx(
                    'flex min-h-12 w-full items-start gap-3 rounded-xl px-3 py-3 text-left ring-1',
                    on ? 'bg-indigo-50 ring-2 ring-indigo-600' : 'bg-white ring-slate-300',
                  )}
                >
                  <span
                    className={cx(
                      'mt-0.5 flex size-5 shrink-0 items-center justify-center border-2 text-xs text-white',
                      multi ? 'rounded-md' : 'rounded-full',
                      on ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300',
                      on && !multi && 'shadow-[inset_0_0_0_3px_white]',
                    )}
                  >
                    {on && multi && '✓'}
                  </span>
                  <span className="text-slate-900">
                    {o.letter && <b className="mr-1">{o.letter.replace(/\)?$/, ')')}</b>}
                    {o.text}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <p className={cx('mt-3 min-h-5 text-sm', dirty && !saving ? 'text-amber-700' : 'text-slate-500')}>{status}</p>
    </article>
  )
}
