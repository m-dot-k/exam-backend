import { useState, type ReactNode } from 'react'

export interface BarItem {
  key: string
  label: string
  value: number
  /** Подробности для подсказки при наведении. */
  details?: ReactNode
}

/**
 * Горизонтальная столбчатая диаграмма одного ряда: один цвет, полоса ≤ 24px,
 * скругление 4px только на конце (у базовой линии — прямой угол), значение у конца
 * полосы цветом текста, подсказка по наведению/фокусу на всю строку.
 */
export function BarChart({
  title,
  items,
  format = (v) => String(v),
  max,
  empty = 'Нет данных.',
}: {
  title: string
  items: BarItem[]
  format?: (value: number) => string
  max?: number
  empty?: ReactNode
}) {
  const [active, setActive] = useState<string | null>(null)
  const top = Math.max(max ?? 0, ...items.map((i) => i.value), 0) || 1

  if (items.length === 0) return <p className="py-6 text-center text-sm text-slate-500">{empty}</p>

  return (
    <figure aria-label={title} className="space-y-1">
      {items.map((item) => {
        const pct = Math.max(0, Math.min(100, (item.value / top) * 100))
        const isActive = active === item.key
        return (
          <div
            key={item.key}
            tabIndex={0}
            role="img"
            aria-label={`${item.label}: ${format(item.value)}`}
            onMouseEnter={() => setActive(item.key)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(item.key)}
            onBlur={() => setActive(null)}
            className="relative grid cursor-default grid-cols-[minmax(0,11rem)_1fr] items-center gap-3 rounded py-1 outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <span className="truncate text-sm text-slate-600" title={item.label}>
              {item.label}
            </span>
            <div className="flex h-5 items-center border-l border-slate-300">
              {item.value > 0 && (
                <div
                  className="h-5 rounded-r-[4px] transition-opacity"
                  style={{ width: `${pct}%`, backgroundColor: '#257de0', opacity: active && !isActive ? 0.55 : 1 }}
                />
              )}
              <span className="ml-2 shrink-0 text-xs font-medium tabular-nums text-slate-700">{format(item.value)}</span>
            </div>
            {isActive && (
              <div
                role="tooltip"
                className="pointer-events-none absolute left-44 top-full z-10 mt-1 min-w-40 rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg"
              >
                <div className="font-medium">{item.label}</div>
                <div className="tabular-nums">{format(item.value)}</div>
                {item.details && <div className="mt-1 text-slate-300">{item.details}</div>}
              </div>
            )}
          </div>
        )
      })}
    </figure>
  )
}
