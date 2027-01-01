import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError, errorMessage, setUnauthorizedHandler, tokens } from '../api/client'
import { net } from '../app/net'
import { authApi } from '../api/endpoints'
import type { Teacher } from '../api/types'

interface AuthValue {
  teacher: Teacher | null
  /** true, пока проверяем сохранённый токен при загрузке страницы */
  checking: boolean
  /** Вход сохранён, но профиль не загрузился (нет связи) */
  loadError: string | null
  retry: () => void
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [teacher, setTeacher] = useState<Teacher | null>(null)
  const [checking, setChecking] = useState(() => Boolean(tokens.access || tokens.refresh))

  const [loadError, setLoadError] = useState<string | null>(null)

  const logout = useCallback(() => {
    tokens.clear()
    setTeacher(null)
    setLoadError(null)
  }, [])

  const restore = useCallback(() => {
    if (!tokens.access && !tokens.refresh) return setChecking(false)
    setChecking(true)
    setLoadError(null)
    authApi
      .me()
      .then(setTeacher)
      // токены стирает только отказ сервера (401, см. client.ts), а не отсутствие сети
      .catch((e) => {
        if (!(e instanceof ApiError && e.status === 401)) setLoadError(errorMessage(e))
      })
      .finally(() => setChecking(false))
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => setTeacher(null))
    restore()
  }, [restore])

  useEffect(() => (loadError ? net.onRetry(restore) : undefined), [loadError, restore])

  const login = useCallback(async (username: string, password: string) => {
    const pair = await authApi.login(username, password)
    tokens.set(pair.access, pair.refresh)
    setTeacher(await authApi.me())
  }, [])

  const value = useMemo(
    () => ({ teacher, checking, loadError, retry: restore, login, logout }),
    [teacher, checking, loadError, restore, login, logout],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth вне AuthProvider')
  return value
}
