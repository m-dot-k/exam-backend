import { useState } from 'react'
import { groupsApi } from '../../../api/endpoints'
import { Button, ErrorBox, Field, Input, Loading, Textarea } from '../../../components/ui'
import { useAction, useAsync } from '../../../hooks/useAsync'
import { ChoiceList, StepFrame, type StepProps } from './shared'

/** Шаг 4. Группа и её студенты: вставка ФИО столбиком → POST /api/groups/{id}/students/. */
export function StepGroup({ test, draft, catalog, next, back }: StepProps) {
  const groups = useAsync(
    () => groupsApi.list({ university: draft.university, direction: draft.direction }),
    [draft.university, draft.direction],
  )
  const [value, setValue] = useState(test?.group ? String(test.group) : '')
  const [newName, setNewName] = useState('')
  const [newYear, setNewYear] = useState('')
  const create = useAction()
  const save = useAction()

  const createGroup = () =>
    create.run(async () => {
      const created = await groupsApi.create({
        university: Number(draft.university),
        direction: draft.direction ? Number(draft.direction) : null,
        name: newName.trim(),
        academic_year: newYear.trim(),
      })
      groups.reload()
      catalog.reload()
      setValue(String(created.id))
      setNewName('')
      setNewYear('')
    })

  const selected = (groups.data ?? []).find((g) => String(g.id) === value)

  return (
    <StepFrame
      step={4}
      title="Группа"
      hint="Студенты группы увидят свои ФИО на странице теста и выберут себя."
      error={save.error || groups.error}
      onBack={back}
      onNext={() => void save.run(() => next({ group: Number(value) }))}
      nextDisabled={!value}
      busy={save.busy}
    >
      {groups.loading && !groups.data ? (
        <Loading />
      ) : (
        <ChoiceList
          name="group"
          value={value}
          onChange={setValue}
          options={(groups.data ?? []).map((g) => ({
            value: String(g.id),
            label: g.name,
            hint: [g.academic_year, `студентов: ${g.students_count}`].filter(Boolean).join(' · '),
          }))}
          empty="Групп этого вуза (и направления) пока нет — создайте ниже."
        />
      )}

      <div className="flex max-w-2xl flex-wrap items-end gap-2">
        <Field label="Новая группа" className="flex-1">
          <Input placeholder="ИВТ-1-25" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </Field>
        <Field label="Учебный год">
          <Input className="w-36" placeholder="2025-2026" value={newYear} onChange={(e) => setNewYear(e.target.value)} />
        </Field>
        <Button variant="secondary" disabled={!newName.trim()} busy={create.busy} onClick={() => void createGroup()}>
          Создать
        </Button>
      </div>
      <ErrorBox error={create.error} />

      {selected && (
        <GroupStudents
          key={selected.id}
          groupId={selected.id}
          groupName={selected.name}
          onChanged={() => {
            groups.reload()
            catalog.reload()
          }}
        />
      )}
    </StepFrame>
  )
}

function GroupStudents({
  groupId,
  groupName,
  onChanged,
}: {
  groupId: number
  groupName: string
  onChanged: () => void
}) {
  const students = useAsync(() => groupsApi.students(groupId), [groupId])
  const [text, setText] = useState('')
  const add = useAction()
  const lines = text.split('\n').filter((l) => l.trim()).length

  const submit = () =>
    add.run(async () => {
      students.setData(await groupsApi.addStudents(groupId, text))
      setText('')
      onChanged()
    })

  return (
    <div className="grid gap-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">
          Студенты группы {groupName} ({students.data?.length ?? '…'})
        </h3>
        <ErrorBox error={students.error} />
        {students.loading && !students.data ? (
          <Loading />
        ) : !students.data?.length ? (
          <p className="text-sm text-amber-700">В группе нет студентов — без них тест не запустить.</p>
        ) : (
          <ol className="max-h-72 list-decimal space-y-0.5 overflow-y-auto pl-6 text-sm text-slate-800">
            {students.data.map((s) => (
              <li key={s.id}>{s.full_name}</li>
            ))}
          </ol>
        )}
      </div>
      <div className="space-y-2">
        <Field label="Добавить ФИО столбиком" hint="Одна строка — один студент. Повторы пропускаются.">
          <Textarea
            className="min-h-48 bg-white font-mono"
            placeholder={'Асанов Бакыт\nИванова Мария\n…'}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <ErrorBox error={add.error} />
        <Button disabled={lines === 0} busy={add.busy} onClick={() => void submit()}>
          Добавить{lines > 0 && ` (${lines})`}
        </Button>
      </div>
    </div>
  )
}
