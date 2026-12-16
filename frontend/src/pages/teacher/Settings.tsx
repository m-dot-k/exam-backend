import { useState, type FormEvent } from 'react'
import { authApi } from '../../api/endpoints'
import type { GradeBounds, TeacherSettings } from '../../api/types'
import { useAuth } from '../../auth/AuthContext'
import { Button, Card, ErrorBox, Field, Input, Loading, PageHeader } from '../../components/ui'
import { useAction, useAsync } from '../../hooks/useAsync'

/** Настройки: GET/PUT /api/auth/settings/, смена пароля POST /api/auth/change-password/. */
export function Settings() {
  const { teacher } = useAuth()
  const settings = useAsync(() => authApi.getSettings(), [])

  return (
    <>
      <PageHeader
        title="Настройки"
        subtitle={teacher && `${teacher.full_name || teacher.username} · логин ${teacher.username}`}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        {settings.data ? (
          <DefaultsForm initial={settings.data} onSaved={settings.setData} />
        ) : (
          <Card title="Значения по умолчанию">
            {settings.error ? <ErrorBox error={settings.error} /> : <Loading />}
          </Card>
        )}
        <PasswordForm />
      </div>
    </>
  )
}

const BOUNDS: { key: keyof GradeBounds; label: string }[] = [
  { key: 'excellent', label: '«Отлично» от, %' },
  { key: 'good', label: '«Хорошо» от, %' },
  { key: 'satisfactory', label: '«Удовл.» от, %' },
]

type NumberKey = Exclude<keyof TeacherSettings, 'grade_bounds'>

function DefaultsForm({ initial, onSaved }: { initial: TeacherSettings; onSaved: (s: TeacherSettings) => void }) {
  const [form, setForm] = useState(initial)
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()

  const setNumber = (key: NumberKey, value: string) => {
    setSaved(false)
    setForm((f) => ({ ...f, [key]: Number(value) }))
  }
  const setBound = (key: keyof GradeBounds, value: string) => {
    setSaved(false)
    setForm((f) => ({ ...f, grade_bounds: { ...f.grade_bounds, [key]: Number(value) } }))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const result = await authApi.saveSettings(form)
      onSaved(result)
      setForm(result)
      setSaved(true)
    })
  }

  const numberField = (key: NumberKey, label: string, max?: number) => (
    <Field label={label}>
      <Input
        type="number"
        min={1}
        max={max}
        required
        value={form[key]}
        onChange={(e) => setNumber(key, e.target.value)}
      />
    </Field>
  )

  return (
    <form onSubmit={submit}>
      <Card title="Значения по умолчанию">
        <p className="mb-4 text-sm text-slate-500">Подставляются в новые тесты и используются при проверке.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {numberField('default_questions_count', 'Вопросов студенту')}
          {numberField('default_duration_minutes', 'Время, минут')}
          {numberField('default_open_threshold', 'Порог открытого ответа, %', 100)}
        </div>

        <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-700">Границы оценок</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          {BOUNDS.map((b) => (
            <Field key={b.key} label={b.label}>
              <Input
                type="number"
                min={1}
                max={100}
                required
                value={form.grade_bounds[b.key]}
                onChange={(e) => setBound(b.key, e.target.value)}
              />
            </Field>
          ))}
        </div>

        <ErrorBox error={error} className="mt-4" />
        <div className="mt-6 flex items-center justify-end gap-3">
          {saved && <span className="text-sm text-emerald-700">Сохранено</span>}
          <Button type="submit" busy={busy}>
            Сохранить
          </Button>
        </div>
      </Card>
    </form>
  )
}

function PasswordForm() {
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [done, setDone] = useState(false)
  const { busy, error, setError, run } = useAction()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setDone(false)
    if (newPassword !== repeat) {
      setError('Новые пароли не совпадают.')
      return
    }
    void run(async () => {
      await authApi.changePassword(oldPassword, newPassword)
      setOldPassword('')
      setNewPassword('')
      setRepeat('')
      setDone(true)
    })
  }

  return (
    <form onSubmit={submit}>
      <Card title="Смена пароля">
        <div className="space-y-4">
          <Field label="Текущий пароль">
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
            />
          </Field>
          <Field label="Новый пароль">
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </Field>
          <Field label="Повторите новый пароль">
            <Input
              type="password"
              autoComplete="new-password"
              required
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </Field>
        </div>
        <ErrorBox error={error} className="mt-4" />
        <div className="mt-6 flex items-center justify-end gap-3">
          {done && <span className="text-sm text-emerald-700">Пароль изменён</span>}
          <Button type="submit" busy={busy}>
            Сменить пароль
          </Button>
        </div>
      </Card>
    </form>
  )
}
