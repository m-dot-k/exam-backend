import { useState } from 'react'
import { errorMessage } from '../../api/client'
import { reportsApi, testsApi } from '../../api/endpoints'
import type { Test } from '../../api/types'
import { Badge, Button, Card, Empty, ErrorBox, Loading, PageHeader, Table, Td, Th } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDate } from '../../lib/format'
import { testStatus } from '../../lib/labels'

/** Печать билетов: GET /api/reports/tests/{id}/tickets/?fmt=docx|pdf для любого теста с группой и вопросами. */
export function PrintTickets() {
  const catalog = useCatalog()
  const tests = useAsync(() => testsApi.list(), [])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const printable = (tests.data ?? []).filter((t) => t.group && t.questions_total > 0)

  const print = async (t: Test, fmt: 'docx' | 'pdf') => {
    if (busy) return // пока готовится один файл, второй не запрашиваем
    setBusy(`${t.id}-${fmt}`)
    setError(null)
    try {
      if (fmt === 'docx') await reportsApi.downloadTicketsDocx(t.id)
      else await reportsApi.openTicketsPdf(t.id)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        title="Печать билетов"
        subtitle="Билеты с шапкой вуза по шаблону теста. Доступны для тестов с группой и загруженными вопросами."
      />
      <ErrorBox error={error || tests.error || catalog.error} className="mb-4" />
      <Card>
        {tests.loading && !tests.data ? (
          <Loading />
        ) : printable.length === 0 ? (
          <Empty>Нет тестов для печати: выберите группу и загрузите билеты в мастере.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Предмет</Th>
                <Th>Группа</Th>
                <Th>Статус</Th>
                <Th>Билетов</Th>
                <Th>Вопросов</Th>
                <Th>Дата экзамена</Th>
                <Th className="text-right">Печать</Th>
              </tr>
            </thead>
            <tbody>
              {printable.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <Td className="font-medium text-slate-900">{t.subject ? catalog.subjectName(t.subject) : 'Без предмета'}</Td>
                  <Td>{catalog.groupName(t.group)}</Td>
                  <Td>
                    <Badge tone={testStatus[t.status].tone}>{testStatus[t.status].label}</Badge>
                  </Td>
                  <Td>{t.tickets_total || '—'}</Td>
                  <Td>{t.questions_total}</Td>
                  <Td>{formatDate(t.exam_date)}</Td>
                  <Td className="whitespace-nowrap text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      busy={busy === `${t.id}-docx`}
                      onClick={() => void print(t, 'docx')}
                    >
                      .docx
                    </Button>{' '}
                    <Button
                      size="sm"
                      variant="secondary"
                      busy={busy === `${t.id}-pdf`}
                      onClick={() => void print(t, 'pdf')}
                    >
                      .pdf
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  )
}
