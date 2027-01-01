import { useEffect, type ReactNode } from 'react'
import type { TestInfo } from '../../api/student'
import { useBackButton } from '../../app/back'
import { Button, Spinner, cx } from '../../components/ui'

/** Склонение: plural(3, 'минута', 'минуты', 'минут') */
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100
  const b = a % 10
  if (a > 10 && a < 20) return many
  if (b > 1 && b < 5) return few
  if (b === 1) return one
  return many
}

/** mm:ss */
export function formatTimer(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Колонка под экран телефона (от 360 px). */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto min-h-dvh w-full max-w-xl px-4 py-4', className)}>{children}</div>
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200', className)}>
      {children}
    </section>
  )
}

/** Вуз, предмет, группа (+ ФИО студента, если уже известно). */
export function TestHeader({ info, student }: { info: TestInfo | null; student?: string }) {
  const line = [student, info?.group && `группа ${info.group}`].filter(Boolean).join(', ')
  return (
    <Panel>
      {info?.university && (
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{info.university}</p>
      )}
      <h1 className="mt-1 text-xl font-semibold leading-tight text-slate-900">
        {info?.subject || 'Экзамен'}
      </h1>
      {line && <p className="mt-1 text-sm text-slate-500">{line}</p>}
    </Panel>
  )
}

export function CenterLoading({ text = 'Загрузка…' }: { text?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 text-slate-500">
      <Spinner className="size-7 text-indigo-600" />
      <span>{text}</span>
    </div>
  )
}

/** Сообщение на весь экран: «Тест закрыт», «Не найден», ошибка с кнопкой «Повторить». */
export function MessageScreen({
  title,
  text,
  tone = 'gray',
  action,
}: {
  title: string
  text?: string
  tone?: 'gray' | 'red'
  action?: { label: string; onClick: () => void }
}) {
  return (
    <Screen className="flex items-center">
      <Panel className="w-full text-center">
        <h1 className={cx('text-lg font-semibold', tone === 'red' ? 'text-red-700' : 'text-slate-900')}>
          {title}
        </h1>
        {text && <p className="mt-2 whitespace-pre-line text-slate-600">{text}</p>}
        {action && (
          <Button className="mt-5 w-full py-3 text-base" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
      </Panel>
    </Screen>
  )
}

export type DialogTone = 'default' | 'warn' | 'danger'

/**
 * Модальное окно для телефона. Не alert(): тот блокирует страницу, а в некоторых
 * браузерах сам считается уходом со страницы.
 */
export function Dialog({
  open,
  title,
  tone = 'default',
  children,
  actions,
}: {
  open: boolean
  title: string
  tone?: DialogTone
  children?: ReactNode
  actions: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-5">
      <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
        <h2
          className={cx(
            'text-lg font-semibold',
            tone === 'warn' && 'text-amber-700',
            tone === 'danger' && 'text-red-700',
            tone === 'default' && 'text-slate-900',
          )}
        >
          {title}
        </h2>
        {children && <div className="mt-2 whitespace-pre-line text-slate-700">{children}</div>}
        <div className="mt-5 flex gap-2 [&>*]:flex-1 [&>*]:py-3 [&>*]:text-base">{actions}</div>
      </div>
    </div>
  )
}

/** Картинка вопроса на весь экран; повторное нажатие — увеличение ×2. */
export function ImageZoom({ src, onClose }: { src: string | null; onClose: () => void }) {
  useBackButton(onClose, src !== null)

  useEffect(() => {
    if (!src) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [src, onClose])

  if (!src) return null
  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-black">
      <img
        src={src}
        alt="Изображение к вопросу"
        className="block h-auto w-full max-w-none cursor-zoom-in data-[big=true]:w-[200%]"
        onClick={(e) => {
          const img = e.currentTarget
          img.dataset.big = img.dataset.big === 'true' ? 'false' : 'true'
        }}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть"
        className="fixed right-3 top-3 flex size-11 items-center justify-center rounded-full bg-white/90 text-xl text-slate-800 shadow"
      >
        ✕
      </button>
    </div>
  )
}
