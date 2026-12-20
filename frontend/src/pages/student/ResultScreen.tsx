import type { AttemptResult, TestInfo } from '../../api/student'
import { formatNumber } from '../../lib/format'
import { Panel, Screen, TestHeader, plural } from './common'
import type { FinishReason } from './TestScreen'

const REASON_TEXT: Record<FinishReason, string | null> = {
  manual: null,
  time: 'Время вышло — ответы отправлены автоматически.',
  blur: 'Превышено количество попыток сворачивания. Тест завершён.',
}

/** §4.5: балл и число правильных («18 из 25, 72 балла»). Правильные ответы не показываются. */
export function ResultScreen({
  info,
  student,
  result,
  reason,
}: {
  info: TestInfo | null
  student?: string
  result: AttemptResult | null
  reason: FinishReason
}) {
  const note = REASON_TEXT[reason]
  const counted = result && result.graded && result.correct_count !== null
  const score = result?.score != null ? Number(result.score) : null

  return (
    <Screen className="space-y-3">
      <TestHeader info={info} student={student} />

      {note && (
        <div
          className={
            reason === 'blur'
              ? 'rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200'
              : 'rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200'
          }
        >
          {note}
        </div>
      )}

      <Panel className="py-6 text-center">
        <h2 className="font-semibold text-slate-900">Тест завершён</h2>
        {result && counted ? (
          <>
            <p className="mt-3 text-5xl font-extrabold text-slate-900">
              {result.correct_count} <span className="text-3xl font-bold text-slate-400">из</span> {result.total}
            </p>
            <p className="mt-1 text-slate-500">правильных ответов</p>
            {score !== null && !Number.isNaN(score) && (
              <p className="mt-4 text-2xl font-bold text-indigo-700">
                {formatNumber(score)} {plural(Math.floor(score), 'балл', 'балла', 'баллов')}
              </p>
            )}
          </>
        ) : (
          <p className="mt-3 text-slate-600">
            Ответы отправлены{result ? `: ${result.answered} из ${result.total}` : ''}. Результат сообщит преподаватель.
          </p>
        )}
      </Panel>

      {result?.preliminary && (
        <div className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          Балл предварительный: часть ответов проверит преподаватель.
        </div>
      )}

      <p className="px-2 py-2 text-center text-sm text-slate-500">
        Правильные ответы не показываются. Страницу можно закрыть.
      </p>
    </Screen>
  )
}
