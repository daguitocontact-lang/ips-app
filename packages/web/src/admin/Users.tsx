import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient, OfflineQueuedError, flushOutbox } from '@ips/shared/lib/api-client'
import { onOutboxChange, getOutboxCount } from '@ips/shared/lib/offline'
import type { User, UserRole, CreateUserInput, UpdateUserInput } from '@ips/shared'

type Row = User & { __pending?: boolean }
type ListResponse = { data: User[]; total: number; page: number; pageSize: number }

type CloseAction = null | { type: 'refetch' } | { type: 'optimistic'; user: Row }

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export default function Users(): React.ReactElement {
  const [users, setUsers] = useState<Row[]>([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<User | null>(null)
  const [creating, setCreating] = useState(false)
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)

  const searchRef = useRef(search)
  searchRef.current = search

  const fetchUsers = useCallback(async (term: string) => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiClient.get<ListResponse>('/users', {
        search: term || undefined,
        pageSize: 100,
      })
      setUsers(res.data)
      setTotal(res.total)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers('')
  }, [fetchUsers])

  // Track connectivity + pending outbox count.
  useEffect(() => {
    const update = () => {
      const now = navigator.onLine
      setOnline(now)
      // Came back online: the auto-flush (wired in main.tsx) runs; refetch
      // shortly after to reconcile with server truth.
      if (now) setTimeout(() => fetchUsers(searchRef.current), 800)
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    getOutboxCount().then(setPending)
    const unsub = onOutboxChange(setPending)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      unsub()
    }
  }, [fetchUsers])

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault()
    fetchUsers(search)
  }

  const onDelete = async (user: Row) => {
    if (!window.confirm(`¿Eliminar a ${user.name} (${user.email})?`)) return
    try {
      await apiClient.delete(`/users/${user.id}`)
      fetchUsers(search)
    } catch (err) {
      if (err instanceof OfflineQueuedError) {
        // Optimistic: drop locally; the delete replays on reconnect.
        setUsers((prev) => prev.filter((u) => u.id !== user.id))
        return
      }
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el usuario.')
    }
  }

  const closeModal = (action: CloseAction) => {
    setEditing(null)
    setCreating(false)
    if (!action) return
    if (action.type === 'refetch') {
      fetchUsers(search)
      return
    }
    // Offline optimistic upsert.
    setUsers((prev) => {
      const exists = prev.some((u) => u.id === action.user.id)
      return exists
        ? prev.map((u) => (u.id === action.user.id ? action.user : u))
        : [action.user, ...prev]
    })
  }

  const sync = async () => {
    setSyncing(true)
    try {
      await flushOutbox()
      await fetchUsers(search)
    } finally {
      setSyncing(false)
    }
  }

  const showBanner = !online || pending > 0

  return (
    <div className="page-inner">
      <div className="page-header">
        <div>
          <h1 className="page-title">Usuarios</h1>
          <p className="page-subtitle">{total} usuarios en total</p>
        </div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>
          + Nuevo usuario
        </button>
      </div>

      {showBanner && (
        <div className={`sync-banner ${online ? 'sync-online' : 'sync-offline'}`}>
          <span>
            {online ? '🟢 Conectado.' : '🔴 Sin conexión — trabajando con datos locales.'}
            {pending > 0 && ` ${pending} cambio(s) pendiente(s) de sincronizar.`}
          </span>
          {pending > 0 && online && (
            <button className="btn btn-secondary btn-sm" onClick={sync} disabled={syncing}>
              {syncing ? 'Sincronizando…' : `Sincronizar (${pending})`}
            </button>
          )}
        </div>
      )}

      <form className="toolbar" onSubmit={onSearch}>
        <input
          className="input"
          placeholder="Buscar por nombre o email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="btn btn-secondary" type="submit">
          Buscar
        </button>
        {search && (
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              setSearch('')
              fetchUsers('')
            }}
          >
            Limpiar
          </button>
        )}
      </form>

      {error && <div className="error-banner">{error}</div>}

      <div className="table">
        <div className="table-row table-head">
          <span>Usuario</span>
          <span>Teléfono</span>
          <span>Rol</span>
          <span>Alta</span>
          <span style={{ textAlign: 'right' }}>Acciones</span>
        </div>

        {loading ? (
          <div className="empty">Cargando…</div>
        ) : users.length === 0 ? (
          <div className="empty">No hay usuarios para mostrar.</div>
        ) : (
          users.map((user) => (
            <div className="table-row" key={user.id}>
              <div>
                <div className="cell-strong">
                  {user.name}
                  {user.__pending && (
                    <span className="badge badge-pending" style={{ marginLeft: 8 }}>
                      Pendiente
                    </span>
                  )}
                </div>
                <div className="cell-dim">{user.email}</div>
              </div>
              <span className="cell-dim">{user.phone || '—'}</span>
              <span>
                <span className={`badge badge-${user.role}`}>
                  {user.role === 'admin' ? 'Admin' : 'Usuario'}
                </span>
                {!user.isActive && (
                  <span className="badge badge-inactive" style={{ marginLeft: 6 }}>
                    Inactivo
                  </span>
                )}
              </span>
              <span className="cell-dim">{formatDate(user.createdAt)}</span>
              <div className="row-actions">
                <button className="btn btn-secondary btn-sm" onClick={() => setEditing(user)}>
                  Editar
                </button>
                <button className="btn btn-danger btn-sm" onClick={() => onDelete(user)}>
                  Eliminar
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {(creating || editing) && <UserModal user={editing} onClose={closeModal} />}
    </div>
  )
}

function UserModal({
  user,
  onClose,
}: {
  user: User | null
  onClose: (action: CloseAction) => void
}): React.ReactElement {
  const isEdit = Boolean(user)
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>(user?.role ?? 'user')
  const [isActive, setIsActive] = useState(user?.isActive ?? true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const optimisticRow = (): Row => ({
    id: user?.id ?? `temp-${Date.now()}`,
    name,
    email,
    phone: phone || null,
    role,
    isActive: isEdit ? isActive : true,
    lastLoginAt: user?.lastLoginAt ?? null,
    createdAt: user?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    __pending: true,
  })

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      if (isEdit && user) {
        const patch: UpdateUserInput = { name, email, phone, role, isActive }
        if (password) patch.password = password
        await apiClient.put(`/users/${user.id}`, patch)
      } else {
        const body: CreateUserInput = { name, email, phone, role, password }
        await apiClient.post('/users', body)
      }
      onClose({ type: 'refetch' })
    } catch (err) {
      if (err instanceof OfflineQueuedError) {
        // Saved to the outbox — reflect it immediately in the UI.
        onClose({ type: 'optimistic', user: optimisticRow() })
        return
      }
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setSaving(false)
    }
  }

  const disabled = saving || !name || !email || (!isEdit && password.length < 8)

  return (
    <div className="modal-overlay" onClick={() => onClose(null)}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2 className="modal-title">{isEdit ? 'Editar usuario' : 'Nuevo usuario'}</h2>

        <div className="form-grid">
          <div className="field">
            <label className="label">Nombre</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="field">
            <label className="label">Email</label>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="label">Teléfono</label>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>

          <div className="field">
            <label className="label">
              Contraseña{' '}
              {isEdit && <span style={{ textTransform: 'none' }}>(dejar vacío para no cambiar)</span>}
            </label>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEdit ? '••••••••' : 'Mínimo 8 caracteres'}
            />
          </div>

          <div className="row-flex">
            <div className="field">
              <label className="label">Rol</label>
              <select
                className="select"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                <option value="user">Usuario</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            {isEdit && (
              <div className="field">
                <label className="label">Estado</label>
                <label className="checkbox-row" style={{ height: 42 }}>
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Activo
                </label>
              </div>
            )}
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button className="btn btn-ghost" type="button" onClick={() => onClose(null)}>
            Cancelar
          </button>
          <button className="btn btn-primary" type="submit" disabled={disabled}>
            {saving ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Crear usuario'}
          </button>
        </div>
      </form>
    </div>
  )
}
