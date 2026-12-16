import { useState } from 'react'
import { universitiesApi } from '../../../api/endpoints'
import type { Test } from '../../../api/types'
import { Button, ErrorBox, Input } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'
import { ChoiceList, StepFrame, type StepProps } from './shared'

/** Шаг 1. Вуз. Для нового теста «Далее» создаёт черновик. */
export function StepUniversity({ test, draft, setDraft, catalog, next }: StepProps) {
  const [value, setValue] = useState(draft.university)
  const [newName, setNewName] = useState('')
  const add = useAction()
  const save = useAction()

  const addUniversity = () =>
    add.run(async () => {
      const created = await universitiesApi.create({ name: newName.trim() })
      catalog.reload()
      setValue(String(created.id))
      setNewName('')
    })

  const submit = () =>
    save.run(async () => {
      const changed = value !== draft.university
      const data: Partial<Test> = {}
      // Другой вуз — прежние группа и шаблон ему не принадлежат.
      if (changed && test) {
        const group = catalog.group(test.group)
        if (group && String(group.university) !== value) data.group = null
        if (test.template) data.template = null
      }
      setDraft(changed ? { university: value, direction: '' } : { university: value })
      await next(data)
    })

  return (
    <StepFrame
      step={1}
      title="Вуз"
      hint="От вуза зависят направления, группы и шапка при печати билетов."
      error={save.error}
      onNext={() => void submit()}
      nextDisabled={!value}
      busy={save.busy}
      nextLabel={test ? 'Сохранить и далее →' : 'Создать черновик и далее →'}
    >
      <ChoiceList
        name="university"
        value={value}
        onChange={setValue}
        options={catalog.universities.map((u) => ({
          value: String(u.id),
          label: u.name,
          hint: [u.faculty, u.department].filter(Boolean).join(' · ') || undefined,
        }))}
        empty="Вузов пока нет — добавьте ниже."
      />
      <div className="flex max-w-xl gap-2">
        <Input placeholder="Новый вуз" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button
          variant="secondary"
          disabled={!newName.trim()}
          busy={add.busy}
          onClick={() => void addUniversity()}
        >
          Добавить
        </Button>
      </div>
      <ErrorBox error={add.error} />
    </StepFrame>
  )
}
