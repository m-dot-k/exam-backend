import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { directionsApi, groupsApi, studentsApi, subjectsApi, ticketTemplatesApi, universitiesApi } from '../../api/endpoints'
import type { Direction, Group, Student, Subject, TicketTemplate, University } from '../../api/types'
import { Button, Card, ErrorBox, Field, PageHeader, Select, Tabs, Textarea } from '../../components/ui'
import { useAction, useAsync } from '../../hooks/useAsync'
import { CrudSection, type FieldDef } from './parts/CrudSection'

type Tab = 'universities' | 'directions' | 'subjects' | 'groups' | 'students' | 'templates'

const TABS: { key: Tab; label: string }[] = [
  { key: 'universities', label: 'Вузы' },
  { key: 'directions', label: 'Направления' },
  { key: 'subjects', label: 'Предметы' },
  { key: 'groups', label: 'Группы' },
  { key: 'students', label: 'Студенты' },
  { key: 'templates', label: 'Шаблоны билетов' },
]

/**
 * Справочники: CRUD /api/universities/, /directions/, /subjects/, /groups/, /students/,
 * /ticket-templates/. Вкладка и фильтры хранятся в адресе (?tab=…&group=…).
 */
export function Directories() {
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'universities') as Tab
  const universities = useAsync(() => universitiesApi.list(), [])
  const directions = useAsync(() => directionsApi.list(), [])
  const groups = useAsync(() => groupsApi.list(), [])

  const ref: Refs = {
    universities: universities.data ?? [],
    directions: directions.data ?? [],
    groups: groups.data ?? [],
    uniName: (id) => universities.data?.find((u) => u.id === id)?.name ?? '—',
    uniOptions: () => (universities.data ?? []).map((u) => ({ value: u.id, label: u.name })),
  }

  const openStudents = (groupId: number) => setParams({ tab: 'students', group: String(groupId) })

  return (
    <>
      <PageHeader title="Справочники" subtitle="Вузы, направления, предметы, группы, студенты и шаблоны печати" />
      <Tabs<Tab> tabs={TABS} value={tab} onChange={(key) => setParams({ tab: key })} />

      {tab === 'universities' && (
        <CrudSection<University>
          title="Вузы"
          items={universities.data}
          loading={universities.loading}
          error={universities.error}
          api={universitiesApi}
          onChanged={universities.reload}
          fields={UNIVERSITY_FIELDS}
          columns={[
            {
              label: 'Название',
              render: (u) => (
                <span className="flex items-center gap-2">
                  {u.logo && <img src={u.logo} alt="" className="size-6 rounded object-contain" />}
                  <span className="font-medium text-slate-900">{u.name}</span>
                </span>
              ),
            },
            { label: 'Факультет', render: (u) => u.faculty || '—' },
            { label: 'Кафедра', render: (u) => u.department || '—' },
            { label: 'Зав. кафедрой', render: (u) => u.head_full_name || '—' },
          ]}
        />
      )}
      {tab === 'directions' && <DirectionsTab refs={ref} onChanged={directions.reload} />}
      {tab === 'subjects' && <SubjectsTab />}
      {tab === 'groups' && <GroupsTab refs={ref} onChanged={groups.reload} onStudents={openStudents} />}
      {tab === 'students' && (
        <StudentsTab
          refs={ref}
          group={params.get('group') ?? ''}
          onGroup={(g) => setParams(g ? { tab: 'students', group: g } : { tab: 'students' })}
          onChanged={groups.reload}
        />
      )}
      {tab === 'templates' && <TemplatesTab refs={ref} />}
    </>
  )
}

interface Refs {
  universities: University[]
  directions: Direction[]
  groups: Group[]
  uniName: (id: number | null) => string
  uniOptions: () => { value: number; label: string }[]
}

const directionLabel = (d: Direction) => `${d.code} ${d.name}`.trim()

function UniversityFilter({ refs, value, onChange }: { refs: Refs; value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} className="w-56" aria-label="Фильтр по вузу">
      <option value="">Все вузы</option>
      {refs.universities.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
        </option>
      ))}
    </Select>
  )
}

// --- Вузы ---

const UNIVERSITY_FIELDS: FieldDef[] = [
  { name: 'name', label: 'Название', required: true },
  { name: 'faculty', label: 'Факультет / институт' },
  { name: 'department', label: 'Кафедра' },
  { name: 'head_full_name', label: 'ФИО зав. кафедрой', hint: 'Печатается в блоке «УТВЕРЖДАЮ».' },
  { name: 'logo', label: 'Логотип', type: 'file', accept: 'image/*' },
  { name: 'header_template', label: 'Шаблон шапки (.docx)', type: 'file', accept: '.docx' },
]

// --- Направления ---

function DirectionsTab({ refs, onChanged }: { refs: Refs; onChanged: () => void }) {
  const [university, setUniversity] = useState('')
  const list = useAsync(() => directionsApi.list({ university }), [university])
  return (
    <CrudSection<Direction>
      title="Направления"
      items={list.data}
      loading={list.loading}
      error={list.error}
      api={directionsApi}
      onChanged={() => {
        list.reload()
        onChanged()
      }}
      defaults={{ university }}
      toolbar={<UniversityFilter refs={refs} value={university} onChange={setUniversity} />}
      fields={[
        { name: 'university', label: 'Вуз', type: 'select', required: true, numeric: true, options: refs.uniOptions },
        { name: 'code', label: 'Код', hint: 'Например, 09.03.01' },
        { name: 'name', label: 'Название', required: true },
      ]}
      columns={[
        { label: 'Код', render: (d) => d.code || '—' },
        { label: 'Название', render: (d) => <span className="font-medium text-slate-900">{d.name}</span> },
        { label: 'Вуз', render: (d) => refs.uniName(d.university) },
      ]}
    />
  )
}

// --- Предметы ---

function SubjectsTab() {
  const list = useAsync(() => subjectsApi.list(), [])
  return (
    <CrudSection<Subject>
      title="Предметы"
      items={list.data}
      loading={list.loading}
      error={list.error}
      api={subjectsApi}
      onChanged={list.reload}
      fields={[{ name: 'name', label: 'Название', required: true }]}
      columns={[{ label: 'Название', render: (s) => <span className="font-medium text-slate-900">{s.name}</span> }]}
    />
  )
}

// --- Группы ---

function GroupsTab({
  refs,
  onChanged,
  onStudents,
}: {
  refs: Refs
  onChanged: () => void
  onStudents: (groupId: number) => void
}) {
  const [university, setUniversity] = useState('')
  const list = useAsync(() => groupsApi.list({ university }), [university])
  const dirName = (id: number | null) => {
    const d = refs.directions.find((x) => x.id === id)
    return d ? directionLabel(d) : '—'
  }

  return (
    <CrudSection<Group>
      title="Группы"
      items={list.data}
      loading={list.loading}
      error={list.error}
      api={groupsApi}
      onChanged={() => {
        list.reload()
        onChanged()
      }}
      defaults={{ university }}
      toolbar={<UniversityFilter refs={refs} value={university} onChange={setUniversity} />}
      fields={[
        {
          name: 'university',
          label: 'Вуз',
          type: 'select',
          required: true,
          numeric: true,
          options: refs.uniOptions,
          resets: ['direction'],
        },
        {
          name: 'direction',
          label: 'Направление',
          type: 'select',
          numeric: true,
          options: (v) =>
            refs.directions
              .filter((d) => String(d.university) === v.university)
              .map((d) => ({ value: d.id, label: directionLabel(d) })),
        },
        { name: 'name', label: 'Название', required: true, hint: 'Например, ИВТ-1-25' },
        { name: 'academic_year', label: 'Учебный год', hint: 'Например, 2025-2026' },
      ]}
      columns={[
        { label: 'Группа', render: (g) => <span className="font-medium text-slate-900">{g.name}</span> },
        { label: 'Учебный год', render: (g) => g.academic_year || '—' },
        { label: 'Вуз', render: (g) => refs.uniName(g.university) },
        { label: 'Направление', render: (g) => dirName(g.direction) },
        { label: 'Студентов', render: (g) => g.students_count },
      ]}
      rowActions={(g) => (
        <Button size="sm" variant="ghost" onClick={() => onStudents(g.id)}>
          Студенты
        </Button>
      )}
    />
  )
}

// --- Студенты ---

function StudentsTab({
  refs,
  group,
  onGroup,
  onChanged,
}: {
  refs: Refs
  group: string
  onGroup: (group: string) => void
  onChanged: () => void
}) {
  const list = useAsync(() => (group ? studentsApi.list({ group }) : Promise.resolve([])), [group])
  const groupOptions = () =>
    refs.groups.map((g) => ({ value: g.id, label: `${g.name}${g.academic_year ? ` (${g.academic_year})` : ''}` }))

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <CrudSection<Student>
        title="Студенты"
        items={group ? list.data : []}
        loading={list.loading}
        error={list.error}
        api={studentsApi}
        onChanged={() => {
          list.reload()
          onChanged()
        }}
        defaults={{ group }}
        emptyText={group ? 'В группе нет студентов.' : 'Выберите группу.'}
        toolbar={
          <Select value={group} onChange={(e) => onGroup(e.target.value)} className="w-56" aria-label="Группа">
            <option value="">— группа —</option>
            {groupOptions().map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        }
        fields={[
          { name: 'group', label: 'Группа', type: 'select', required: true, numeric: true, options: groupOptions },
          { name: 'full_name', label: 'ФИО', required: true },
        ]}
        columns={[{ label: 'ФИО', render: (s) => <span className="text-slate-900">{s.full_name}</span> }]}
      />
      <PasteStudents
        group={group}
        onAdded={() => {
          list.reload()
          onChanged()
        }}
      />
    </div>
  )
}

/** Вставка ФИО столбиком: POST /api/groups/{id}/students/ {"text": "..."} */
function PasteStudents({ group, onAdded }: { group: string; onAdded: () => void }) {
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()
  const lines = text.split('\n').filter((l) => l.trim()).length

  const submit = () =>
    run(async () => {
      await groupsApi.addStudents(Number(group), text)
      setText('')
      onAdded()
    })

  return (
    <Card title="Добавить списком">
      <div className="space-y-3">
        <Field label="ФИО столбиком" hint="Одна строка — один студент. Уже существующие пропускаются.">
          <Textarea
            className="min-h-64 font-mono"
            placeholder={'Асанов Бакыт\nИванова Мария\n…'}
            value={text}
            disabled={!group}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <ErrorBox error={error} />
        <Button className="w-full" disabled={!group || lines === 0} busy={busy} onClick={() => void submit()}>
          {group ? `Добавить${lines > 0 ? ` (${lines})` : ''}` : 'Сначала выберите группу'}
        </Button>
      </div>
    </Card>
  )
}

// --- Шаблоны билетов ---

function TemplatesTab({ refs }: { refs: Refs }) {
  const [university, setUniversity] = useState('')
  const list = useAsync(() => ticketTemplatesApi.list({ university }), [university])
  return (
    <CrudSection<TicketTemplate>
      title="Шаблоны билетов"
      items={list.data}
      loading={list.loading}
      error={list.error}
      api={ticketTemplatesApi}
      onChanged={list.reload}
      defaults={{ university, name: 'Стандартный', show_approval: true, tickets_per_sheet: '1' }}
      toolbar={<UniversityFilter refs={refs} value={university} onChange={setUniversity} />}
      fields={[
        { name: 'university', label: 'Вуз', type: 'select', required: true, numeric: true, options: refs.uniOptions },
        { name: 'name', label: 'Название', required: true },
        {
          name: 'tickets_per_sheet',
          label: 'Билетов на листе',
          type: 'select',
          required: true,
          numeric: true,
          options: () => [
            { value: 1, label: '1' },
            { value: 2, label: '2' },
          ],
        },
        { name: 'show_approval', label: 'Блок «УТВЕРЖДАЮ»', type: 'checkbox' },
      ]}
      columns={[
        { label: 'Название', render: (t) => <span className="font-medium text-slate-900">{t.name}</span> },
        { label: 'Вуз', render: (t) => refs.uniName(t.university) },
        { label: 'Билетов на листе', render: (t) => t.tickets_per_sheet },
        { label: '«УТВЕРЖДАЮ»', render: (t) => (t.show_approval ? 'да' : 'нет') },
      ]}
    />
  )
}
