import { useState } from 'react'
import { ticketTemplatesApi } from '../../../api/endpoints'
import { Button, Checkbox, ErrorBox, Field, Input, Loading, Select } from '../../../components/ui'
import { useAction, useAsync } from '../../../hooks/useAsync'
import { ChoiceList, StepFrame, type StepProps } from './shared'

/** Шаг 5. Шаблон печати билетов вуза. */
export function StepTemplate({ test, draft, catalog, next, back }: StepProps) {
  const templates = useAsync(() => ticketTemplatesApi.list({ university: draft.university }), [draft.university])
  const [value, setValue] = useState(test?.template ? String(test.template) : '')
  const [name, setName] = useState('')
  const [approval, setApproval] = useState(true)
  const [perSheet, setPerSheet] = useState<'1' | '2'>('1')
  const create = useAction()
  const save = useAction()

  const createTemplate = () =>
    create.run(async () => {
      const created = await ticketTemplatesApi.create({
        university: Number(draft.university),
        name: name.trim(),
        show_approval: approval,
        tickets_per_sheet: perSheet === '2' ? 2 : 1,
      })
      templates.reload()
      setValue(String(created.id))
      setName('')
    })

  return (
    <StepFrame
      step={5}
      title="Шаблон"
      hint={`Шаблоны вуза «${catalog.universityName(Number(draft.university) || null)}»: блок «УТВЕРЖДАЮ» и количество билетов на листе.`}
      error={save.error || templates.error}
      onBack={back}
      onNext={() => void save.run(() => next({ template: value ? Number(value) : null }))}
      busy={save.busy}
    >
      {templates.loading && !templates.data ? (
        <Loading />
      ) : (
        <ChoiceList
          name="template"
          value={value}
          onChange={setValue}
          options={[
            { value: '', label: 'Без шаблона', hint: 'Стандартная печать: «УТВЕРЖДАЮ», 1 билет на листе' },
            ...(templates.data ?? []).map((t) => ({
              value: String(t.id),
              label: t.name,
              hint: `${t.show_approval ? 'с «УТВЕРЖДАЮ»' : 'без «УТВЕРЖДАЮ»'} · билетов на листе: ${t.tickets_per_sheet}`,
            })),
          ]}
        />
      )}

      <div className="flex max-w-3xl flex-wrap items-end gap-3">
        <Field label="Новый шаблон" className="flex-1">
          <Input placeholder="Название" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Билетов на листе">
          <Select className="w-24" value={perSheet} onChange={(e) => setPerSheet(e.target.value as '1' | '2')}>
            <option value="1">1</option>
            <option value="2">2</option>
          </Select>
        </Field>
        <Checkbox
          className="pb-2"
          label="«УТВЕРЖДАЮ»"
          checked={approval}
          onChange={(e) => setApproval(e.target.checked)}
        />
        <Button variant="secondary" disabled={!name.trim()} busy={create.busy} onClick={() => void createTemplate()}>
          Создать
        </Button>
      </div>
      <ErrorBox error={create.error} />
    </StepFrame>
  )
}
