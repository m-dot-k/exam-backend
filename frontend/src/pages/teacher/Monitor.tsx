import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { errorMessage } from '../../api/client'
import { attemptsApi, testsApi } from '../../api/endpoints'
import type { MonitorRow, MonitorStatus, Test } from '../../api/types'
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Table, Td, Th } from '../../components/ui'
import { useAction, useAsync, useInterval } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDateTime } from '../../lib/format'
import { attemptStatus, testStatus } from '../../lib/labels'
import { LinkQr } from './parts/LinkQr'

const POLL_MS = 4000

/** Мониторинг: GET /api/tests/{id}/monitor/ раз в несколько секунд, пока тест идёт. */
export function Monitor() {
  const id = Number(useParams().id)
  const test = useAsync(() => testsApi.get(id), [id])

  if (test.loading && !test.data) return <Loading />
  if (!test.data) return <ErrorBox error={test.error ?? 'Тест не найден.'} />
  if (test.data.status === 'draft') return <Navigate to={`/tests/${id}/edit`} replace />
  return <MonitorView test={test.data} onTestChange={test.setData} />
}

function MonitorView({ test, onTestChange }: { test: Test; onTestChange: (t: Test) => void }) {
  const navigate = useNavigate()
  const catalog = useCatalog()
  const running = test.status === 'running'
  const monitor = useAsync(() => testsApi.monitor(test.id), [test.id])
  const link = useAsync(() => (running ? testsApi.link(test.id) : Promise.resolve(null)), [test.id, running])
  const action = useAction()

  useInterval(monitor.reload, running ? POLL_MS : null)

  const rows = monitor.data ?? []
  const count = (pred: (r: MonitorRow) => boolean) => rows.filter(pred).length
  const notStarted = count((r) => r.status === 'not_started')
  const inProgress = count((r) => r.status === 'in_progress')
  const done = rows.length - notStarted - inProgress

  const closeTest = () =>
    action.run(async () => {
      if (!confirm('Закрыть тест? Ссылка перестанет открываться, незавершённые попытки будут закрыты.')) return
      onTestChange(await testsApi.close(test.id))
      navigate(`/tests/${test.id}/report`)
    })

  const allowRetake = async (row: MonitorRow) => {
    if (!row.attempt_id) return
    if (!confirm(`Разрешить пересдачу для «${row.full_name}»? Текущая попытка будет аннулирована.`)) return
    try {
      await attemptsApi.allowRetake(row.attempt_id)
      monitor.reload()
    } catch (e) {
      action.setError(errorMessage(e))
    }
  }

  return (
    <>
      <PageHeader
        title={`Мониторинг: ${catalog.subjectName(test.subject)}`}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={testStatus[test.status].tone}>{testStatus[test.status].label}</Badge>
            <span>Группа {catalog.groupName(test.group)}</span>
            <span>· запущен {formatDateTime(test.launched_at)}</span>
            <Link to="/tests" className="text-indigo-600 hover:underline">
              ← Мои тесты
            </Link>
          </span>
        }
        actions={
          running ? (
            <Button variant="danger" busy={action.busy} onClick={() => void closeTest()}>
              Закрыть тест
            </Button>
          ) : (
            <Button onClick={() => navigate(`/tests/${test.id}/report`)}>Отчёт</Button>
          )
        }
      />

      <ErrorBox error={action.error} className="mb-4" />

      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <div className="space-y-6">
          {running && (
            <Card title="Ссылка для студентов">
              <ErrorBox error={link.error} />
              {link.data ? <LinkQr info={link.data} /> : !link.error && <Loading />}
            </Card>
          )}
          <Card title="Сводка">
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-slate-500">В группе</dt>
              <dd className="font-medium">{rows.length}</dd>
              <dt className="text-slate-500">Не начали</dt>
              <dd className="font-medium">{notStarted}</dd>
              <dt className="text-slate-500">Проходят</dt>
              <dd className="font-medium">{inProgress}</dd>
              <dt className="text-slate-500">Завершили</dt>
              <dd className="font-medium">{done}</dd>
              <dt className="text-slate-500">Вопросов</dt>
              <dd className="font-medium">{test.questions_count}</dd>
              <dt className="text-slate-500">Время</dt>
              <dd className="font-medium">{test.duration_minutes} мин</dd>
            </dl>
          </Card>
        </div>

        <Card
          title="Студенты"
          actions={
            running && (
              <span className="flex items-center gap-2 text-xs text-slate-500">
                <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                обновляется каждые {POLL_MS / 1000} с
              </span>
            )
          }
        >
          <ErrorBox error={monitor.error} className="mb-4" />
          {monitor.loading && !monitor.data ? (
            <Loading />
          ) : rows.length === 0 ? (
            <Empty>В группе нет студентов.</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>ФИО</Th>
                  <Th>Статус</Th>
                  <Th>Ответов</Th>
                  <Th>Сворачиваний</Th>
                  <Th>Отметки</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.student_id}>
                    <Td className="font-medium text-slate-900">{row.full_name}</Td>
                    <Td>
                      <StatusBadge status={row.status} />
                    </Td>
                    <Td>
                      {row.answered} / {test.questions_count}
                    </Td>
                    <Td className={row.blur_count > 0 ? 'font-medium text-red-600' : undefined}>{row.blur_count}</Td>
                    <Td>{row.ip_conflict && <Badge tone="amber">совпадение IP</Badge>}</Td>
                    <Td className="text-right">
                      {running && row.attempt_id && (
                        <Button size="sm" variant="ghost" onClick={() => void allowRetake(row)}>
                          Разрешить пересдачу
                        </Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  )
}

function StatusBadge({ status }: { status: MonitorStatus }) {
  return <Badge tone={attemptStatus[status].tone}>{attemptStatus[status].label}</Badge>
}
