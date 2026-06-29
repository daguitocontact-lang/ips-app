import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { apiClient, flushOutbox } from '@ips/shared/lib/api-client'
import { setActiveCryptor } from '@ips/shared/lib/crypto'
import type { AuthResponse } from '@ips/shared'
import { useAuthStore } from './stores/auth-store'
import { WebCryptor } from './lib/web-cryptor'
import { ThemeToggle } from './components/ThemeToggle'

export default function Login(): React.ReactElement {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const setSession = useAuthStore((s) => s.setSession)
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/admin/users'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await apiClient.post<AuthResponse>('/auth/login', { email, password })
      if (res.user.role !== 'admin') {
        throw new Error('Esta cuenta no tiene permisos de administrador.')
      }
      // Unlock encrypted local storage by deriving the key from the password
      // (held only in memory), then flush anything queued while locked/offline.
      setActiveCryptor(await WebCryptor.fromPassword(password))
      setSession(res.user, res.accessToken, res.refreshToken)
      void flushOutbox()
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setSubmitting(false)
    }
  }

  const disabled = submitting || !email || !password

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ justifyContent: 'space-between', width: '100%' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <span className="brand-dot">IPS</span>
            <strong>IPS Admin</strong>
          </span>
          <ThemeToggle />
        </div>

        <div>
          <h1 className="title">Iniciar sesión</h1>
          <p className="subtitle">Accedé al panel de administración.</p>
        </div>

        <div className="field">
          <label className="label">Email</label>
          <input
            className="input"
            type="email"
            placeholder="admin@ips.app"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
          />
        </div>

        <div className="field">
          <label className="label">Contraseña</label>
          <input
            className="input"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>

        {error && <div className="error-banner">{error}</div>}

        <button className="btn btn-primary" type="submit" disabled={disabled}>
          {submitting ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </div>
  )
}
