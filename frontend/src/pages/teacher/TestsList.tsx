import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { errorMessage } from '../../api/client'
import { testsApi } from '../../api/endpoints'
import type { Test, TestStatus } from '../../api/types'
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Table, Tabs, Td, Th } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDate, formatDateTime } from '../../lib/format'
import { testStatus } from '../../lib/labels'
import { testPath } from '../../lib/routes'
import { CopyTestModal } from './parts/CopyTestModal'

type Filter = 'all' | TestStatus

/** Мои тесты: GET /api/tests/, действия POST /copy/ и POST /close/. */
export function TestsList() {
  const navigate = useNavigate()
  const catalog = useCatalog()
  const [filter, setFilter] = useState<Filter>('all')
  const tests = useAsync(() => testsApi.list(filter === 'all' ? undefined : { status: filter }), [filter])
  const [copying, setCopying] = useState<Test | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const act = async (test: Test, question: string, action: () => Promise<unknown>) => {
    if (!confirm(question)) return
    setBusyId(test.id)
    setError(null)
    try {
      await action()
      tests.reload()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  const closeTest = (t: Test) =>
    act(t, 'Закрыть тест? Ссылка перестанет открываться, незавершённые попытки будут закрыты.', () =>
      testsApi.close(t.id),
    )
  const removeDraft = (t: Test) => act(t, 'Удалить черновик вместе с вопросами?', () => testsApi.remove(t.id))

  return (
    <>
      <PageHeader
        title="Мои тесты"
        actions={<Button onClick={() => navigate('/tests/new')}>+ Создать тест</Button>}
      />

      <Tabs<Filter>
        value={filter}
        onChange={setFilter}
        tabs={[
          { key: 'all', label: 'Все' },
          { key: 'draft', label: 'Черновики' },
          { key: 'running', label: 'Идут' },
          { key: 'closed', label: 'Завершённые' },
        ]}
      />

      <ErrorBox error={error || tests.error || catalog.error} className="mb-4" />

      <Card>
        {tests.loading && !tests.data ? (
          <Loading />
        ) : !tests.data?.length ? (
          <Empty>Тестов нет.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Предмет</Th>
                <Th>Группа</Th>
                <Th>Статус</Th>
                <Th>Вопросы</Th>
                <Th>Дата экзамена</Th>
                <Th>Создан</Th>
                <Th className="text-right">Действия</Th>
              </tr>
            </thead>
            <tbody>
              {tests.data.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <Td>
                    <Link to={testPath(t)} className="font-medium text-indigo-700 hover:underline">
                      {t.subject ? catalog.subjectName(t.subject) : 'Без предмета'}
                    </Link>
                  </Td>
                  <Td>{catalog.groupName(t.group)}</Td>
                  <Td>
                    <Badge tone={testStatus[t.status].tone}>{testStatus[t.status].label}</Badge>
                  </Td>
                  <Td>
                    {t.questions_count} из {t.questions_total}
                  </Td>
                  <Td>{formatDate(t.exam_date)}</Td>
                  <Td className="text-slate-500">{formatDateTime(t.created_at)}</Td>
                  <Td className="whitespace-nowrap text-right">
                    {t.status === 'draft' && (
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/tests/${t.id}/edit`)}>
                        Продолжить
                      </Button>
                    )}
                    {t.status === 'running' && (
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/tests/${t.id}/monitor`)}>
                        Мониторинг
                      </Button>
                    )}
                    {t.status === 'closed' && (
                      <Button size="sm" variant="ghost" onClick={() => navigate(`/tests/${t.id}/report`)}>
                        Отчёт
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setCopying(t)}>
                      Копия
                    </Button>
                    {t.status === 'running' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        busy={busyId === t.id}
                        onClick={() => void closeTest(t)}
                      >
                        Закрыть
                      </Button>
                    )}
                    {t.status === 'draft' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        busy={busyId === t.id}
                        onClick={() => void removeDraft(t)}
                      >
                        Удалить
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <CopyTestModal test={copying} groups={catalog.groups} onClose={() => setCopying(null)} />
    </>
  )
}
