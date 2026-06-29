import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { flushOutbox } from '@ips/shared/lib/api-client'
import { isDesktop } from '../lib/platform'
import {
  getQueue,
  listCacheEntries,
  getLastSync,
  clearLocalData,
  type QueuedRequest,
  type LocalCacheEntry,
} from '@ips/shared/lib/offline'
import { listBlobs, clearBlobs, type LocalBlob } from '@ips/shared/lib/blob-store'

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

function fmtRelative(ts: number | null): string {
  if (!ts) return 'nunca'
  const s = Math.round((Date.now() - ts) / 1000)
  if (s < 60) return `hace ${s}s`
  const m = Math.round(s / 60)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} h`
  return new Date(ts).toLocaleString('es-ES')
}

function fmtAbsolute(ts: number | null): string {
  return ts ? new Date(ts).toLocaleString('es-ES') : '—'
}

export default function Config(): React.ReactElement {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [lastSync, setLastSyncState] = useState<number | null>(null)
  const [queue, setQueue] = useState<QueuedRequest[]>([])
  const [cache, setCache] = useState<LocalCacheEntry[]>([])
  const [blobs, setBlobs] = useState<LocalBlob[]>([])
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [q, c, b, ls] = await Promise.all([
      getQueue(),
      listCacheEntries(),
      listBlobs(),
      getLastSync(),
    ])
    setQueue(q)
    setCache(c)
    setBlobs(b)
    setLastSyncState(ls)
  }, [])

  useEffect(() => {
    void load()
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [load])

  const onSync = async () => {
    setBusy('sync')
    try {
      await flushOutbox()
      await load()
    } finally {
      setBusy(null)
    }
  }

  const onClear = async () => {
    if (!window.confirm('¿Borrar todos los datos locales (caché, cola y archivos)? La sesión se mantiene.')) return
    setBusy('clear')
    try {
      await clearLocalData()
      await clearBlobs()
      await load()
    } finally {
      setBusy(null)
    }
  }

  const cacheBytes = cache.reduce((a, e) => a + e.sizeBytes, 0)
  const blobBytes = blobs.reduce((a, e) => a + e.sizeBytes, 0)
  const totalBytes = cacheBytes + blobBytes

  // Desktop-only feature — in a plain browser, bounce back to Users.
  if (!isDesktop()) return <Navigate to="/admin/users" replace />

  return (
    <div className="page-inner">
      <div className="page-header">
        <div>
          <h1 className="page-title">Configuración</h1>
          <p className="page-subtitle">Datos guardados localmente y estado de sincronización</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-secondary" onClick={onSync} disabled={!online || busy !== null}>
            {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar ahora'}
          </button>
          <button className="btn btn-danger" onClick={onClear} disabled={busy !== null}>
            {busy === 'clear' ? 'Borrando…' : 'Borrar datos locales'}
          </button>
        </div>
      </div>

      <div className={`sync-banner ${online ? 'sync-online' : 'sync-offline'}`}>
        <span>
          {online ? '🟢 Conectado al servidor.' : '🔴 Sin conexión — usando datos locales.'}
          {' '}Última sincronización con la web: <strong>{fmtRelative(lastSync)}</strong> ({fmtAbsolute(lastSync)})
        </span>
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-value">{cache.length}</span>
          <span className="stat-label">Datasets en caché</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{queue.length}</span>
          <span className="stat-label">Cambios pendientes</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{blobs.length}</span>
          <span className="stat-label">Archivos locales</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{fmtBytes(totalBytes)}</span>
          <span className="stat-label">Tamaño total</span>
        </div>
      </div>

      {/* ─── Outbox ─── */}
      <div>
        <h2 className="config-section-title">Cambios pendientes de sincronizar ({queue.length})</h2>
        <div className="table">
          <div className="table-row table-head" style={{ gridTemplateColumns: '1fr 2fr 1.2fr' }}>
            <span>Operación</span>
            <span>Recurso</span>
            <span style={{ textAlign: 'right' }}>Creado</span>
          </div>
          {queue.length === 0 ? (
            <div className="empty">No hay cambios pendientes.</div>
          ) : (
            queue.map((q) => (
              <div className="table-row" key={q.id} style={{ gridTemplateColumns: '1fr 2fr 1.2fr' }}>
                <span><span className="badge badge-pending">{q.method}</span></span>
                <span className="mono cell-dim">{q.path}</span>
                <span className="cell-dim" style={{ textAlign: 'right' }}>{fmtRelative(q.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ─── Read cache ─── */}
      <div>
        <h2 className="config-section-title">Caché de lectura ({cache.length})</h2>
        <div className="table">
          <div className="table-row table-head" style={{ gridTemplateColumns: '2fr 1.2fr 1fr' }}>
            <span>Recurso</span>
            <span>Última actualización</span>
            <span style={{ textAlign: 'right' }}>Tamaño</span>
          </div>
          {cache.length === 0 ? (
            <div className="empty">No hay datos en caché todavía.</div>
          ) : (
            cache.map((e) => (
              <div className="table-row" key={e.path} style={{ gridTemplateColumns: '2fr 1.2fr 1fr' }}>
                <span className="mono cell-dim">{e.path}</span>
                <span className="cell-dim" title={fmtAbsolute(e.cachedAt)}>{fmtRelative(e.cachedAt)}</span>
                <span className="cell-dim" style={{ textAlign: 'right' }}>{fmtBytes(e.sizeBytes)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* ─── Files ─── */}
      <div>
        <h2 className="config-section-title">Archivos cifrados ({blobs.length}) · {fmtBytes(blobBytes)}</h2>
        <div className="table">
          <div className="table-row table-head" style={{ gridTemplateColumns: '3fr 1fr' }}>
            <span>Clave</span>
            <span style={{ textAlign: 'right' }}>Tamaño</span>
          </div>
          {blobs.length === 0 ? (
            <div className="empty">No hay archivos guardados localmente.</div>
          ) : (
            blobs.map((b) => (
              <div className="table-row" key={b.key} style={{ gridTemplateColumns: '3fr 1fr' }}>
                <span className="mono cell-dim">{b.key}</span>
                <span className="cell-dim" style={{ textAlign: 'right' }}>{fmtBytes(b.sizeBytes)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
