import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setUnauthorizedHandler, tokens } from '../api/client'
import { authApi } from '../api/endpoints'
import type { Teacher } from '../api/types'

interface AuthValue {
  teacher: Teacher | null
  /** true, пока проверяем сохранённый токен при загрузке страницы */
  checking: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [teacher, setTeacher] = useState<Teacher | null>(null)
  const [checking, setChecking] = useState(() => Boolean(tokens.access || tokens.refresh))

  const logout = useCallback(() => {
    tokens.clear()
    setTeacher(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => setTeacher(null))
    if (!tokens.access && !tokens.refresh) return
    authApi
      .me()
      .then(setTeacher)
      .catch(() => tokens.clear())
      .finally(() => setChecking(false))
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const pair = await authApi.login(username, password)
    tokens.set(pair.access, pair.refresh)
    setTeacher(await authApi.me())
  }, [])

  const value = useMemo(() => ({ teacher, checking, login, logout }), [teacher, checking, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth вне AuthProvider')
  return value
}
