import { useState } from 'react'
import { subjectsApi } from '../../../api/endpoints'
import { Button, ErrorBox, Input } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'
import { ChoiceList, StepFrame, type StepProps } from './shared'

/** Шаг 3. Предмет (предметы — личные у каждого преподавателя). */
export function StepSubject({ test, catalog, next, back }: StepProps) {
  const [value, setValue] = useState(test?.subject ? String(test.subject) : '')
  const [newName, setNewName] = useState('')
  const add = useAction()
  const save = useAction()

  const addSubject = () =>
    add.run(async () => {
      const created = await subjectsApi.create({ name: newName.trim() })
      catalog.reload()
      setValue(String(created.id))
      setNewName('')
    })

  return (
    <StepFrame
      step={3}
      title="Предмет"
      error={save.error}
      onBack={back}
      onNext={() => void save.run(() => next({ subject: Number(value) }))}
      nextDisabled={!value}
      busy={save.busy}
    >
      <ChoiceList
        name="subject"
        value={value}
        onChange={setValue}
        options={catalog.subjects.map((s) => ({ value: String(s.id), label: s.name }))}
        empty="Предметов пока нет — добавьте ниже."
      />
      <div className="flex max-w-xl gap-2">
        <Input placeholder="Новый предмет" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button variant="secondary" disabled={!newName.trim()} busy={add.busy} onClick={() => void addSubject()}>
          Добавить
        </Button>
      </div>
      <ErrorBox error={add.error} />
    </StepFrame>
  )
}
