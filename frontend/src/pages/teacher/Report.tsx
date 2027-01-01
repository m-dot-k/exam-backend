import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { errorMessage } from '../../api/client'
import { answersApi, reportsApi, testsApi } from '../../api/endpoints'
import type { Grade, ManualVerdict, Report as ReportData, ReportAnswer, ReportSort } from '../../api/types'
import { Badge, Button, Card, ErrorBox, Loading, PageHeader, Select, Table, Td, Th, cx } from '../../components/ui'
import { useAction, useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDate, formatDuration, formatNumber } from '../../lib/format'
import { attemptStatus, grades, questionTypes, verdicts } from '../../lib/labels'
import { BarChart } from './parts/BarChart'
import { CopyTestModal } from './parts/CopyTestModal'

const GRADE_ORDER: Grade[] = ['excellent', 'good', 'satisfactory', 'fail']

/**
 * Отчёт: GET /api/reports/tests/{id}/?sort=score|name|time, ручная оценка открытых ответов
 * PATCH /api/answers/{id}/, графики, выгрузка /xlsx/ и /tickets/?fmt=docx|pdf.
 */
export function Report() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const catalog = useCatalog()
  const [sort, setSort] = useState<ReportSort>('score')
  const test = useAsync(() => testsApi.get(id), [id])
  const report = useAsync(() => reportsApi.test(id, sort), [id, sort])
  const [copying, setCopying] = useState(false)
  const files = useAction()

  if (test.loading && !test.data) return <Loading />
  if (!test.data) return <ErrorBox error={test.error ?? 'Тест не найден.'} />
  const t = test.data

  if (t.status !== 'closed') {
    return (
      <Card title="Отчёт">
        <p className="text-slate-700">Отчёт доступен после закрытия теста.</p>
        <Button
          className="mt-4"
          onClick={() => navigate(t.status === 'running' ? `/tests/${id}/monitor` : `/tests/${id}/edit`)}
        >
          {t.status === 'running' ? 'К мониторингу' : 'К мастеру теста'}
        </Button>
      </Card>
    )
  }

  const data = report.data

  return (
    <>
      <PageHeader
        title={`Отчёт: ${data?.subject || catalog.subjectName(t.subject)}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {data && (
              <span>
                {data.university} · группа {data.group} · {formatDate(data.date)}
              </span>
            )}
            <Link to="/results" className="text-indigo-600 hover:underline">
              ← Результаты
            </Link>
          </span>
        }
        actions={
          <>
            <Button variant="secondary" busy={files.busy} onClick={() => void files.run(() => reportsApi.downloadXlsx(id, sort))}>
              Excel (.xlsx)
            </Button>
            <Button variant="secondary" busy={files.busy} onClick={() => void files.run(() => reportsApi.downloadTicketsDocx(id))}>
              Билеты .docx
            </Button>
            <Button variant="secondary" busy={files.busy} onClick={() => void files.run(() => reportsApi.openTicketsPdf(id))}>
              Билеты .pdf
            </Button>
            <Button onClick={() => setCopying(true)}>Копия теста</Button>
          </>
        }
      />

      <ErrorBox error={files.error || report.error} className="mb-4" />

      {!data ? (
        report.loading && <Loading />
      ) : (
        <div className="space-y-6">
          <Summary report={data} />
          <Charts report={data} />
          <Results report={data} sort={sort} onSort={setSort} onChanged={report.reload} />
        </div>
      )}

      <CopyTestModal test={copying ? t : null} groups={catalog.groups} onClose={() => setCopying(false)} />
    </>
  )
}

function Summary({ report }: { report: ReportData }) {
  const attended = report.rows.filter((r) => r.attempt_id !== null).length
  const disputed = report.rows.filter((r) => r.has_disputed).length
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      <Stat label="Средний балл" value={formatNumber(report.average_score)} />
      <Stat label="Явились" value={`${attended} из ${report.total}`} />
      <Stat label="Сдали" value={`${report.passed} из ${attended}`} />
      <Stat label="Ждут проверки" value={String(disputed)} warn={disputed > 0} />
    </div>
  )
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 flex items-center gap-2 text-2xl font-semibold text-slate-900">
        {value}
        {warn && <Badge tone="amber">есть спорные</Badge>}
      </div>
    </div>
  )
}

function Charts({ report }: { report: ReportData }) {
  const attended = report.rows.filter((r) => r.attempt_id !== null)
  const byScore = [...attended].sort((a, b) => Number(b.score) - Number(a.score))

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Распределение оценок">
        <BarChart
          title="Распределение оценок"
          format={(v) => `${v} чел.`}
          items={GRADE_ORDER.map((g) => ({
            key: g,
            label: grades[g].label,
            value: report.grade_distribution[g] ?? 0,
            details: attended.length
              ? `${Math.round(((report.grade_distribution[g] ?? 0) / attended.length) * 100)}% явившихся`
              : undefined,
          }))}
        />
      </Card>
      <Card title="Баллы студентов">
        <BarChart
          title="Баллы студентов"
          format={(v) => formatNumber(v)}
          empty="Никто не сдавал тест."
          items={byScore.map((r) => ({
            key: String(r.student_id),
            label: r.full_name,
            value: Number(r.score),
            details: (
              <>
                Верно: {r.correct_count}
                {r.grade && ` · ${grades[r.grade].label}`}
                {` · время ${formatDuration(r.duration_seconds)}`}
              </>
            ),
          }))}
        />
      </Card>
    </div>
  )
}

function Results({
  report,
  sort,
  onSort,
  onChanged,
}: {
  report: ReportData
  sort: ReportSort
  onSort: (s: ReportSort) => void
  onChanged: () => void
}) {
  const [open, setOpen] = useState<Set<number>>(new Set())
  const toggle = (studentId: number) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(studentId)) next.delete(studentId)
      else next.add(studentId)
      return next
    })

  return (
    <Card
      title="Результаты"
      actions={
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Сортировка
          <Select value={sort} onChange={(e) => onSort(e.target.value as ReportSort)} className="w-40">
            <option value="score">по баллу</option>
            <option value="name">по ФИО</option>
            <option value="time">по времени</option>
          </Select>
        </label>
      }
    >
      <Table>
        <thead>
          <tr>
            <Th>№</Th>
            <Th>ФИО</Th>
            <Th>Верно</Th>
            <Th>Балл</Th>
            <Th>Оценка</Th>
            <Th>Время</Th>
            <Th>Сворач.</Th>
            <Th>Статус</Th>
            <Th>Отметки</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row, i) => (
            <Fragment key={row.student_id}>
              <tr className={row.has_disputed ? 'bg-amber-50' : undefined}>
                <Td className="text-slate-400">{i + 1}</Td>
                <Td className="font-medium text-slate-900">{row.full_name}</Td>
                <Td>{row.attempt_id ? row.correct_count : '—'}</Td>
                <Td className="font-medium">{row.attempt_id ? formatNumber(row.score) : '—'}</Td>
                <Td>{row.grade && <Badge tone={grades[row.grade].tone}>{grades[row.grade].label}</Badge>}</Td>
                <Td>{formatDuration(row.duration_seconds)}</Td>
                <Td>{row.attempt_id ? row.blur_count : '—'}</Td>
                <Td>
                  <Badge tone={attemptStatus[row.status].tone}>{attemptStatus[row.status].label}</Badge>
                </Td>
                <Td className="space-x-1">
                  {row.has_disputed && <Badge tone="amber">спорные</Badge>}
                  {row.ip_conflict && <Badge tone="red">IP</Badge>}
                </Td>
                <Td className="text-right">
                  {row.answers && row.answers.length > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => toggle(row.student_id)}>
                      {open.has(row.student_id) ? 'Скрыть' : 'Ответы'}
                    </Button>
                  )}
                </Td>
              </tr>
              {open.has(row.student_id) && row.answers && (
                <tr>
                  <Td colSpan={10} className="bg-slate-50">
                    <ol className="space-y-3 py-2">
                      {row.answers.map((a, n) => (
                        <AnswerItem key={a.question_id} index={n + 1} answer={a} onChanged={onChanged} />
                      ))}
                    </ol>
                  </Td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </Table>
    </Card>
  )
}

/** Ответ студента; открытый ответ можно оценить вручную: PATCH /api/answers/{id}/ {"verdict"}. */
function AnswerItem({ index, answer: a, onChanged }: { index: number; answer: ReportAnswer; onChanged: () => void }) {
  const [busy, setBusy] = useState<ManualVerdict | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canGrade = a.type === 'open' && a.answer_id !== null

  const setVerdict = async (verdict: ManualVerdict) => {
    if (!a.answer_id) return
    setBusy(verdict)
    setError(null)
    try {
      await answersApi.setVerdict(a.answer_id, verdict)
      onChanged()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const v = verdicts[a.verdict]
  return (
    <li className={cx('rounded-lg bg-white p-3 ring-1', a.verdict === 'disputed' ? 'ring-amber-300' : 'ring-slate-200')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-xs text-slate-500">
            {index}. {questionTypes[a.type]}
          </div>
          <div className="whitespace-pre-line text-sm text-slate-800">{a.question}</div>
          <div className="text-sm">
            <span className="text-slate-500">Ответ: </span>
            {a.type === 'open' ? (
              <span className="whitespace-pre-line">{a.text || '—'}</span>
            ) : (
              <span>{a.selected.length ? a.selected.join('; ') : '—'}</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {a.match_percent != null && <span className="text-xs text-slate-500">совпадение {a.match_percent}%</span>}
            <Badge tone={v.tone}>{v.label}</Badge>
            {a.manually_set && <Badge tone="violet">вручную</Badge>}
          </div>
          {canGrade && (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant={a.verdict === 'correct' ? 'primary' : 'secondary'}
                busy={busy === 'correct'}
                disabled={busy !== null}
                onClick={() => void setVerdict('correct')}
              >
                Верно
              </Button>
              <Button
                size="sm"
                variant={a.verdict === 'wrong' ? 'danger' : 'secondary'}
                busy={busy === 'wrong'}
                disabled={busy !== null}
                onClick={() => void setVerdict('wrong')}
              >
                Неверно
              </Button>
            </div>
          )}
        </div>
      </div>
      <ErrorBox error={error} className="mt-2" />
    </li>
  )
}
