import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { ApiError, errorMessage } from '../../api/client'
import { isApp } from '../../app/config'
import { useAuth } from '../../auth/AuthContext'
import { Button, ErrorBox, Field, Input, Loading } from '../../components/ui'

/**
 * Вход преподавателя: POST /api/auth/login/ → access + refresh в localStorage,
 * затем GET /api/auth/me/ (см. AuthContext).
 */
export function Login() {
  const { teacher, checking, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (checking) return <Loading />
  if (teacher) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(username.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? 'Неверный логин или пароль.' : errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={(e) => void submit(e)}
        className="w-full max-w-sm space-y-5 rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200"
      >
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Кабинет преподавателя</h1>
          <p className="mt-1 text-sm text-slate-500">Электронный экзамен</p>
        </div>
        <Field label="Логин">
          <Input
            autoFocus
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </Field>
        <Field label="Пароль">
          <Input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <ErrorBox error={error} />
        <Button type="submit" busy={busy} className="w-full">
          Войти
        </Button>
        {isApp && (
          <Link to="/start" className="block py-2 text-center text-sm text-indigo-600">
            ← Назад
          </Link>
        )}
      </form>
    </div>
  )
}
