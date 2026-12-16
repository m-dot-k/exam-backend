import { Navigate, Outlet, useLocation } from 'react-router'
import { Loading } from '../components/ui'
import { useAuth } from './AuthContext'

export function RequireAuth() {
  const { teacher, checking } = useAuth()
  const location = useLocation()

  if (checking) return <Loading />
  if (!teacher) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}
