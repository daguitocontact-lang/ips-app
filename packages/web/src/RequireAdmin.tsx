import { Navigate, useLocation } from 'react-router-dom'
import { useAuthStore } from './stores/auth-store'

export function RequireAdmin({ children }: { children: React.ReactElement }): React.ReactElement {
  const user = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const location = useLocation()

  if (!token || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }
  if (user.role !== 'admin') {
    return <Navigate to="/login" replace />
  }
  return children
}
