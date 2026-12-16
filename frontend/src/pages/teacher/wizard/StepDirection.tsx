import { useState } from 'react'
import { directionsApi } from '../../../api/endpoints'
import type { Test } from '../../../api/types'
import { Button, ErrorBox, Input, Loading } from '../../../components/ui'
import { useAction, useAsync } from '../../../hooks/useAsync'
import { ChoiceList, StepFrame, type StepProps } from './shared'

/** Шаг 2. Направление вуза (необязательно). */
export function StepDirection({ test, draft, setDraft, catalog, next, back }: StepProps) {
  const directions = useAsync(() => directionsApi.list({ university: draft.university }), [draft.university])
  const [value, setValue] = useState(draft.direction)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const add = useAction()
  const save = useAction()

  const addDirection = () =>
    add.run(async () => {
      const created = await directionsApi.create({
        university: Number(draft.university),
        code: code.trim(),
        name: name.trim(),
      })
      directions.reload()
      setValue(String(created.id))
      setCode('')
      setName('')
    })

  const submit = () =>
    save.run(async () => {
      const data: Partial<Test> = {}
      // Выбранная раньше группа другого направления больше не подходит.
      const group = catalog.group(test?.group ?? null)
      if (group && value && String(group.direction ?? '') !== value) data.group = null
      setDraft({ direction: value })
      await next(data)
    })

  return (
    <StepFrame
      step={2}
      title="Направление"
      hint={`Вуз: ${catalog.universityName(Number(draft.university) || null)}. Направление сужает список групп; его можно не выбирать.`}
      error={save.error || directions.error}
      onBack={back}
      onNext={() => void submit()}
      busy={save.busy}
    >
      {directions.loading && !directions.data ? (
        <Loading />
      ) : (
        <ChoiceList
          name="direction"
          value={value}
          onChange={setValue}
          options={[
            { value: '', label: 'Без направления', hint: 'Показать все группы вуза' },
            ...(directions.data ?? []).map((d) => ({
              value: String(d.id),
              label: `${d.code} ${d.name}`.trim(),
            })),
          ]}
        />
      )}
      <div className="flex max-w-2xl gap-2">
        <Input className="w-36" placeholder="Код" value={code} onChange={(e) => setCode(e.target.value)} />
        <Input placeholder="Новое направление" value={name} onChange={(e) => setName(e.target.value)} />
        <Button variant="secondary" disabled={!name.trim()} busy={add.busy} onClick={() => void addDirection()}>
          Добавить
        </Button>
      </div>
      <ErrorBox error={add.error} />
    </StepFrame>
  )
}
