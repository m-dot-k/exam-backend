import { useNavigate } from 'react-router'
import { testsApi } from '../../../api/endpoints'
import type { LaunchInfo, Test } from '../../../api/types'
import { Button } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'
import { formatDate, formatNumber } from '../../../lib/format'
import { ipPolicies } from '../../../lib/labels'
import { LinkQr } from '../parts/LinkQr'
import { StepFrame, type StepProps } from './shared'

/** Шаг 8. Проверка и запуск: POST /api/tests/{id}/launch/ → ссылка + QR. */
export function StepLaunch({
  test,
  draft,
  catalog,
  back,
  launched,
  onLaunched,
}: StepProps & { test: Test; launched: LaunchInfo | null; onLaunched: (info: LaunchInfo) => void }) {
  const navigate = useNavigate()
  const launch = useAction()
  const group = catalog.group(test.group)

  if (launched) {
    return (
      <StepFrame step={8} title="Тест запущен">
        <div className="grid gap-6 md:grid-cols-[300px_1fr]">
          <LinkQr info={launched} />
          <div className="space-y-3 text-sm text-slate-700">
            <p>Покажите QR-код или ссылку студентам. Ход теста виден в мониторинге.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => navigate(`/tests/${test.id}/monitor`)}>Открыть мониторинг</Button>
              <Button variant="secondary" onClick={() => navigate('/tests')}>
                Мои тесты
              </Button>
            </div>
          </div>
        </div>
      </StepFrame>
    )
  }

  const checks: { ok: boolean; text: string }[] = [
    { ok: Boolean(draft.university), text: `Вуз: ${catalog.universityName(Number(draft.university) || null)}` },
    { ok: Boolean(test.subject), text: `Предмет: ${catalog.subjectName(test.subject)}` },
    { ok: Boolean(group), text: `Группа: ${catalog.groupName(test.group)}` },
    { ok: Boolean(group && group.students_count > 0), text: `Студентов в группе: ${group?.students_count ?? 0}` },
    { ok: test.questions_total > 0, text: `Загружено вопросов: ${test.questions_total}` },
    {
      ok: test.questions_count > 0 && test.questions_count <= test.questions_total,
      text: `Вопросов студенту: ${test.questions_count} (из ${test.questions_total})`,
    },
  ]
  const ready = checks.every((c) => c.ok)

  const start = () =>
    launch.run(async () => {
      if (!confirm('Запустить тест? После запуска вопросы и настройки менять нельзя.')) return
      onLaunched(await testsApi.launch(test.id))
    })

  return (
    <StepFrame
      step={8}
      title="Запуск"
      hint="После запуска появятся ссылка и QR-код для студентов."
      error={launch.error}
      onBack={back}
      onNext={() => void start()}
      nextLabel="Запустить тест"
      nextDisabled={!ready}
      busy={launch.busy}
    >
      <div className="grid gap-8 md:grid-cols-2">
        <ul className="space-y-2 text-sm">
          {checks.map((c) => (
            <li key={c.text} className="flex items-center gap-2">
              <span className={c.ok ? 'text-emerald-600' : 'text-red-600'}>{c.ok ? '✓' : '✕'}</span>
              <span className="text-slate-800">{c.text}</span>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-500">Дата</dt>
          <dd>{formatDate(test.exam_date)}</dd>
          <dt className="text-slate-500">Время</dt>
          <dd>{test.duration_minutes} мин</dd>
          <dt className="text-slate-500">Баллов за вопрос</dt>
          <dd>{formatNumber(test.points_per_question)}</dd>
          <dt className="text-slate-500">Макс. балл</dt>
          <dd>{formatNumber(test.max_score)}</dd>
          <dt className="text-slate-500">Сворачиваний</dt>
          <dd>{test.blur_limit || 'без автозавершения'}</dd>
          <dt className="text-slate-500">Совпадение IP</dt>
          <dd>{ipPolicies[test.ip_policy]}</dd>
          <dt className="text-slate-500">Порядок</dt>
          <dd>{test.shuffle ? 'случайный' : 'как в файле'}</dd>
        </dl>
      </div>
    </StepFrame>
  )
}
