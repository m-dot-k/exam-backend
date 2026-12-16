import type { ReactNode } from 'react'
import type { Test } from '../../../api/types'
import { Button, Card, ErrorBox } from '../../../components/ui'
import type { useCatalog } from '../../../hooks/useCatalog'

export const STEPS = [
  'Вуз',
  'Направление',
  'Предмет',
  'Группа',
  'Шаблон',
  'Загрузка .docx',
  'Настройки',
  'Запуск',
] as const

/**
 * Вуз и направление — не поля теста (тест хранит группу), поэтому мастер держит
 * их у себя и в localStorage, чтобы черновик можно было продолжить позже.
 */
export interface WizardDraft {
  university: string
  direction: string
}

export interface StepProps {
  /** null — только на шаге 1 нового теста, пока черновик ещё не создан. */
  test: Test | null
  draft: WizardDraft
  setDraft: (patch: Partial<WizardDraft>) => void
  catalog: ReturnType<typeof useCatalog>
  /** Сохранить черновик (PATCH /api/tests/{id}/, для нового — POST) и перейти к следующему шагу. */
  next: (data?: Partial<Test>) => Promise<void>
  back: () => void
  reloadTest: () => void
}

/** Каркас шага: заголовок, содержимое, ошибка и кнопки «Назад / Далее». */
export function StepFrame({
  step,
  title,
  hint,
  children,
  error,
  onBack,
  onNext,
  nextLabel = 'Сохранить и далее →',
  nextDisabled,
  busy,
}: {
  step: number
  title: string
  hint?: ReactNode
  children: ReactNode
  error?: string | null
  onBack?: () => void
  onNext?: () => void
  nextLabel?: string
  nextDisabled?: boolean
  busy?: boolean
}) {
  return (
    <Card title={`Шаг ${step} из ${STEPS.length}. ${title}`}>
      {hint && <p className="mb-5 text-sm text-slate-500">{hint}</p>}
      <div className="space-y-5">{children}</div>
      <ErrorBox error={error} className="mt-5" />
      {(onBack || onNext) && (
        <div className="mt-6 flex justify-between gap-2 border-t border-slate-100 pt-5">
          {onBack ? (
            <Button variant="secondary" onClick={onBack}>
              ← Назад
            </Button>
          ) : (
            <span />
          )}
          {onNext && (
            <Button busy={busy} disabled={nextDisabled} onClick={onNext}>
              {nextLabel}
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}

/** Список вариантов выбора в виде строк с радиокнопкой. */
export function ChoiceList<T extends string>({
  name,
  value,
  onChange,
  options,
  empty,
}: {
  name: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: ReactNode; hint?: ReactNode }[]
  empty?: ReactNode
}) {
  if (options.length === 0) return <p className="text-sm text-slate-500">{empty ?? 'Нет вариантов.'}</p>
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => (
        <label
          key={o.value}
          className={`flex cursor-pointer items-start gap-3 rounded-lg p-3 ring-1 ${
            value === o.value ? 'bg-indigo-50 ring-indigo-400' : 'bg-white ring-slate-200 hover:bg-slate-50'
          }`}
        >
          <input
            type="radio"
            name={name}
            className="mt-0.5 size-4 accent-indigo-600"
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          <span>
            <span className="block text-sm font-medium text-slate-900">{o.label}</span>
            {o.hint && <span className="block text-xs text-slate-500">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  )
}
