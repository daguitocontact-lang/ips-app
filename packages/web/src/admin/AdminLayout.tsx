import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { apiClient, getClientRefreshToken } from '@ips/shared/lib/api-client'
import { setActiveCryptor } from '@ips/shared/lib/crypto'
import { useAuthStore } from '../stores/auth-store'
import { ThemeToggle } from '../components/ThemeToggle'
import { isDesktop } from '../lib/platform'

export function AdminLayout(): React.ReactElement {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const navigate = useNavigate()

  const handleLogout = async () => {
    const refreshToken = getClientRefreshToken()
    if (refreshToken) {
      // Best-effort server-side revocation; ignore failures.
      try {
        await apiClient.post('/auth/logout', { refreshToken })
      } catch {
        /* ignore */
      }
    }
    // Lock encrypted local storage (drop the in-memory key).
    setActiveCryptor(null)
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="admin">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-dot">IPS</div>
          <span>IPS Admin</span>
        </div>

        <NavLink to="/admin/users" className="nav-link">
          Usuarios
        </NavLink>
        {isDesktop() && (
          <NavLink to="/admin/config" className="nav-link">
            Configuración
          </NavLink>
        )}

        <div className="sidebar-footer">
          <div className="sidebar-user">
            {user?.name}
            <br />
            {user?.email}
          </div>
          <ThemeToggle />
          <button className="btn btn-secondary btn-sm" onClick={handleLogout}>
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
