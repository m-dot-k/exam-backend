import { Navigate, Outlet, useLocation } from 'react-router'
import { Button, ErrorBox, Loading } from '../components/ui'
import { useAuth } from './AuthContext'

export function RequireAuth() {
  const { teacher, checking, loadError, retry, logout } = useAuth()
  const location = useLocation()

  if (checking) return <Loading />
  if (!teacher && loadError)
    return (
      <div className="mx-auto max-w-sm space-y-3 p-6">
        <ErrorBox error={loadError} />
        <Button className="w-full" onClick={retry}>
          Повторить
        </Button>
        <Button variant="secondary" className="w-full" onClick={logout}>
          Выйти
        </Button>
      </div>
    )
  if (!teacher) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}
