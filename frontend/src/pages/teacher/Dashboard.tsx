import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { testsApi } from '../../api/endpoints'
import type { Test } from '../../api/types'
import { Button, Card, Empty, ErrorBox, Loading, PageHeader, Table, Td, Th } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDate, formatDateTime } from '../../lib/format'

/** Главная: активные (идут) и завершённые (закрытые) тесты. */
export function Dashboard() {
  const navigate = useNavigate()
  const catalog = useCatalog()
  const active = useAsync(() => testsApi.list({ status: 'running' }), [])
  const finished = useAsync(() => testsApi.list({ status: 'closed' }), [])

  return (
    <>
      <PageHeader
        title="Главная"
        subtitle="Идущие сейчас и завершённые тесты"
        actions={<Button onClick={() => navigate('/tests/new')}>+ Создать тест</Button>}
      />
      <ErrorBox error={catalog.error} className="mb-4" />

      <div className="space-y-6">
        <Card
          title={`Активные тесты${active.data ? ` (${active.data.length})` : ''}`}
          actions={
            <span className="flex items-center gap-2 text-xs text-slate-500">
              <span className="size-2 rounded-full bg-emerald-500" /> идут сейчас
            </span>
          }
        >
          <ErrorBox error={active.error} className="mb-4" />
          {active.loading && !active.data ? (
            <Loading />
          ) : !active.data?.length ? (
            <Empty>Сейчас нет идущих тестов.</Empty>
          ) : (
            <TestTable
              tests={active.data}
              catalog={catalog}
              dateLabel="Запущен"
              date={(t) => formatDateTime(t.launched_at)}
              action={(t) => (
                <Link to={`/tests/${t.id}/monitor`} className="text-indigo-600 hover:underline">
                  Мониторинг
                </Link>
              )}
            />
          )}
        </Card>

        <Card
          title={`Завершённые тесты${finished.data ? ` (${finished.data.length})` : ''}`}
          actions={
            <Link to="/results" className="text-sm text-indigo-600 hover:underline">
              Все результаты →
            </Link>
          }
        >
          <ErrorBox error={finished.error} className="mb-4" />
          {finished.loading && !finished.data ? (
            <Loading />
          ) : !finished.data?.length ? (
            <Empty>Завершённых тестов пока нет.</Empty>
          ) : (
            <TestTable
              tests={finished.data.slice(0, 10)}
              catalog={catalog}
              dateLabel="Закрыт"
              date={(t) => formatDateTime(t.closed_at)}
              action={(t) => (
                <Link to={`/tests/${t.id}/report`} className="text-indigo-600 hover:underline">
                  Отчёт
                </Link>
              )}
            />
          )}
        </Card>
      </div>
    </>
  )
}

function TestTable({
  tests,
  catalog,
  dateLabel,
  date,
  action,
}: {
  tests: Test[]
  catalog: ReturnType<typeof useCatalog>
  dateLabel: string
  date: (t: Test) => string
  action: (t: Test) => ReactNode
}) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Предмет</Th>
          <Th>Группа</Th>
          <Th>Дата экзамена</Th>
          <Th>{dateLabel}</Th>
          <Th>Вопросов</Th>
          <Th />
        </tr>
      </thead>
      <tbody>
        {tests.map((t) => (
          <tr key={t.id} className="hover:bg-slate-50">
            <Td className="font-medium text-slate-900">{t.subject ? catalog.subjectName(t.subject) : 'Без предмета'}</Td>
            <Td>{catalog.groupName(t.group)}</Td>
            <Td>{formatDate(t.exam_date)}</Td>
            <Td className="text-slate-500">{date(t)}</Td>
            <Td>{t.questions_count}</Td>
            <Td className="text-right">{action(t)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  )
}
