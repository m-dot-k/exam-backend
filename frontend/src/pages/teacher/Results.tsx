import { useState } from 'react'
import { Link } from 'react-router'
import { reportsApi } from '../../api/endpoints'
import type { ArchiveFilters, Grade } from '../../api/types'
import { Button, Card, Empty, ErrorBox, Field, Loading, PageHeader, Select, Table, Td, Th } from '../../components/ui'
import { useAsync } from '../../hooks/useAsync'
import { useCatalog } from '../../hooks/useCatalog'
import { formatDate, formatNumber } from '../../lib/format'
import { grades } from '../../lib/labels'

const EMPTY: ArchiveFilters = { academic_year: '', semester: '', university: '', subject: '', group: '' }
const GRADE_ORDER: Grade[] = ['excellent', 'good', 'satisfactory', 'fail']

/** Результаты: архив закрытых тестов GET /api/reports/results/ с фильтрами. */
export function Results() {
  const catalog = useCatalog()
  const [filters, setFilters] = useState<ArchiveFilters>(EMPTY)
  const results = useAsync(() => reportsApi.results(filters), [JSON.stringify(filters)])

  const set = (patch: ArchiveFilters) => setFilters((f) => ({ ...f, ...patch }))
  const toId = (value: string) => (value ? Number(value) : '')
  const years = [...new Set(catalog.groups.map((g) => g.academic_year).filter(Boolean))].sort().reverse()
  const groups = catalog.groups.filter((g) => !filters.university || g.university === filters.university)

  return (
    <>
      <PageHeader title="Результаты" subtitle="Завершённые тесты с итогами по группам" />

      <Card className="mb-6">
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Учебный год">
            <Select value={filters.academic_year} onChange={(e) => set({ academic_year: e.target.value })}>
              <option value="">Все</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Семестр">
            <Select value={filters.semester} onChange={(e) => set({ semester: e.target.value as ArchiveFilters['semester'] })}>
              <option value="">Все</option>
              <option value="1">1 (сентябрь–январь)</option>
              <option value="2">2 (февраль–август)</option>
            </Select>
          </Field>
          <Field label="Вуз">
            <Select value={filters.university} onChange={(e) => set({ university: toId(e.target.value), group: '' })}>
              <option value="">Все</option>
              {catalog.universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Предмет">
            <Select value={filters.subject} onChange={(e) => set({ subject: toId(e.target.value) })}>
              <option value="">Все</option>
              {catalog.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Группа">
            <Select value={filters.group} onChange={(e) => set({ group: toId(e.target.value) })}>
              <option value="">Все</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} {g.academic_year && `(${g.academic_year})`}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button variant="secondary" className="w-full" onClick={() => setFilters(EMPTY)}>
              Сбросить
            </Button>
          </div>
        </div>
      </Card>

      <ErrorBox error={results.error || catalog.error} className="mb-4" />

      <Card>
        {results.loading && !results.data ? (
          <Loading />
        ) : !results.data?.length ? (
          <Empty>Завершённых тестов по этим фильтрам нет.</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Дата</Th>
                <Th>Предмет</Th>
                <Th>Группа</Th>
                <Th>Вуз</Th>
                <Th>Средний балл</Th>
                <Th>Сдали</Th>
                {GRADE_ORDER.map((g) => (
                  <Th key={g}>{grades[g].label}</Th>
                ))}
                <Th />
              </tr>
            </thead>
            <tbody>
              {results.data.map((r) => (
                <tr key={r.test_id} className="hover:bg-slate-50">
                  <Td>{formatDate(r.date)}</Td>
                  <Td className="font-medium text-slate-900">{r.subject || '—'}</Td>
                  <Td>{r.group}</Td>
                  <Td>{r.university}</Td>
                  <Td>{formatNumber(r.average_score)}</Td>
                  <Td>
                    {r.passed} / {r.total}
                  </Td>
                  {GRADE_ORDER.map((g) => (
                    <Td key={g}>{r.grade_distribution[g] ?? 0}</Td>
                  ))}
                  <Td className="text-right">
                    <Link to={`/tests/${r.test_id}/report`} className="text-indigo-600 hover:underline">
                      Отчёт
                    </Link>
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
