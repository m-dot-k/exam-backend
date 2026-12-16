import { useState, type ReactNode } from 'react'
import { errorMessage } from '../../../api/client'
import type { Id } from '../../../api/types'
import { Button, Card, Checkbox, Empty, ErrorBox, Field, Input, Loading, Modal, Select, Table, Td, Th } from '../../../components/ui'
import { useAction } from '../../../hooks/useAsync'

export type FieldValue = string | boolean | File | null
export type Values = Record<string, FieldValue>

export interface FieldDef {
  name: string
  label: string
  type?: 'text' | 'number' | 'select' | 'checkbox' | 'file'
  required?: boolean
  hint?: string
  /** Варианты select; могут зависеть от уже введённых значений. */
  options?: (values: Values) => { value: Id | string; label: string }[]
  /** Значение select — ID (число); пусто → null. */
  numeric?: boolean
  /** Поля, которые сбрасываются при изменении этого (направление при смене вуза). */
  resets?: string[]
  accept?: string
}

export interface Column<T> {
  label: string
  render: (item: T) => ReactNode
}

export interface CrudApi<T> {
  create: (data: Partial<T> | FormData) => Promise<T>
  update: (id: Id, data: Partial<T> | FormData) => Promise<T>
  remove: (id: Id) => Promise<void>
}

/**
 * Таблица справочника + форма создания/правки в модальном окне.
 * Если выбран файл — отправляется multipart (FormData), иначе JSON; правка — PATCH.
 */
export function CrudSection<T extends { id: Id }>({
  title,
  items,
  loading,
  error,
  columns,
  fields,
  api,
  onChanged,
  toolbar,
  defaults = {},
  rowActions,
  emptyText = 'Записей нет.',
}: {
  title: string
  items: T[] | undefined
  loading: boolean
  error: string | null
  columns: Column<T>[]
  fields: FieldDef[]
  api: CrudApi<T>
  onChanged: () => void
  toolbar?: ReactNode
  defaults?: Values
  rowActions?: (item: T) => ReactNode
  emptyText?: ReactNode
}) {
  const [editing, setEditing] = useState<T | 'new' | null>(null)
  const [values, setValues] = useState<Values>({})
  const [removeError, setRemoveError] = useState<string | null>(null)
  const { busy, error: saveError, setError, run } = useAction()

  const open = (item: T | 'new') => {
    const initial: Values = {}
    for (const f of fields) {
      if (f.type === 'file') {
        initial[f.name] = null
        continue
      }
      const raw = item === 'new' ? defaults[f.name] : (item as unknown as Record<string, unknown>)[f.name]
      initial[f.name] =
        f.type === 'checkbox' ? Boolean(raw ?? false) : raw === null || raw === undefined ? '' : String(raw)
    }
    setValues(initial)
    setError(null)
    setEditing(item)
  }

  const change = (field: FieldDef, value: FieldValue) =>
    setValues((prev) => {
      const next = { ...prev, [field.name]: value }
      for (const name of field.resets ?? []) next[name] = ''
      return next
    })

  const buildBody = (): Partial<T> | FormData => {
    if (fields.some((f) => f.type === 'file' && values[f.name] instanceof File)) {
      const form = new FormData()
      for (const f of fields) {
        const v = values[f.name]
        if (v instanceof File) form.append(f.name, v)
        else if (f.type !== 'file' && v !== null) form.append(f.name, String(v))
      }
      return form
    }
    const data: Record<string, unknown> = {}
    for (const f of fields) {
      if (f.type === 'file') continue
      const v = values[f.name]
      if (f.type === 'checkbox') data[f.name] = Boolean(v)
      else if (f.numeric || f.type === 'number') data[f.name] = v === '' || v === null ? null : Number(v)
      else data[f.name] = typeof v === 'string' ? v.trim() : v
    }
    return data as unknown as Partial<T>
  }

  const submit = () =>
    run(async () => {
      const body = buildBody()
      if (editing === 'new') await api.create(body)
      else if (editing) await api.update(editing.id, body)
      setEditing(null)
      onChanged()
    })

  const remove = async (item: T) => {
    if (!confirm('Удалить запись?')) return
    setRemoveError(null)
    try {
      await api.remove(item.id)
      onChanged()
    } catch (e) {
      setRemoveError(errorMessage(e))
    }
  }

  const missing = fields.some((f) => f.required && f.type !== 'checkbox' && !values[f.name])

  return (
    <Card
      title={title}
      actions={
        <>
          {toolbar}
          <Button size="sm" onClick={() => open('new')}>
            + Добавить
          </Button>
        </>
      }
    >
      <ErrorBox error={error || removeError} className="mb-4" />
      {loading && !items ? (
        <Loading />
      ) : !items?.length ? (
        <Empty>{emptyText}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              {columns.map((c) => (
                <Th key={c.label}>{c.label}</Th>
              ))}
              <Th />
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-slate-50">
                {columns.map((c) => (
                  <Td key={c.label}>{c.render(item)}</Td>
                ))}
                <Td className="whitespace-nowrap text-right">
                  {rowActions?.(item)}
                  <Button size="sm" variant="ghost" onClick={() => open(item)}>
                    Изменить
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => void remove(item)}>
                    Удалить
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal
        open={editing !== null}
        title={editing === 'new' ? `${title}: новая запись` : `${title}: изменение`}
        onClose={() => setEditing(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Отмена
            </Button>
            <Button busy={busy} disabled={missing} onClick={() => void submit()}>
              Сохранить
            </Button>
          </>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!missing) void submit()
          }}
        >
          {fields.map((f) => (
            <FieldInput
              key={f.name}
              field={f}
              values={values}
              current={editing && editing !== 'new' ? (editing as unknown as Record<string, unknown>)[f.name] : null}
              onChange={(v) => change(f, v)}
            />
          ))}
          <button type="submit" hidden />
        </form>
        <ErrorBox error={saveError} />
      </Modal>
    </Card>
  )
}

function FieldInput({
  field: f,
  values,
  current,
  onChange,
}: {
  field: FieldDef
  values: Values
  current: unknown
  onChange: (value: FieldValue) => void
}) {
  const value = values[f.name]

  if (f.type === 'checkbox') {
    return <Checkbox label={f.label} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
  }

  if (f.type === 'file') {
    return (
      <Field label={f.label} hint={f.hint}>
        {typeof current === 'string' && current && (
          <a href={current} target="_blank" rel="noreferrer" className="block text-xs text-indigo-600 hover:underline">
            Текущий файл
          </a>
        )}
        <input type="file" accept={f.accept} onChange={(e) => onChange(e.target.files?.[0] ?? null)} className="text-sm" />
      </Field>
    )
  }

  if (f.type === 'select') {
    return (
      <Field label={f.label + (f.required ? ' *' : '')} hint={f.hint}>
        <Select value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">{f.required ? '— выберите —' : '—'}</option>
          {(f.options?.(values) ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>
    )
  }

  return (
    <Field label={f.label + (f.required ? ' *' : '')} hint={f.hint}>
      <Input
        type={f.type === 'number' ? 'number' : 'text'}
        value={String(value ?? '')}
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  )
}
