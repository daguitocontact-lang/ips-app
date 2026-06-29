/**
 * Offline outbox: when a write can't reach the API, it is persisted here and
 * replayed later (on reconnect or manual sync). Plain, dependency-free, and
 * persisted through the injected KeyValueStore.
 */
import { getOfflineStore } from './storage'

const QUEUE_KEY = 'ips.outbox'
/** Prefix for cached GET responses (shared with the api-client). */
export const CACHE_PREFIX = 'ips.cache:'
const META_LAST_SYNC = 'ips.meta.lastSync'

export type QueuedMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface QueuedRequest {
  id: string
  method: QueuedMethod
  path: string
  body?: unknown
  createdAt: number
  /** Optional human label for UI ("Crear usuario Ana"). */
  label?: string
}

function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// ─── Change notifications (for UI badges) ────────────────────────────────────
type Listener = (count: number) => void
const listeners = new Set<Listener>()

export function onOutboxChange(cb: Listener): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

async function emit(): Promise<void> {
  const count = (await getQueue()).length
  for (const l of listeners) l(count)
}

// ─── Persistence ─────────────────────────────────────────────────────────────
export async function getQueue(): Promise<QueuedRequest[]> {
  const raw = await getOfflineStore().getItem(QUEUE_KEY)
  if (!raw) return []
  try {
    return JSON.parse(raw) as QueuedRequest[]
  } catch {
    return []
  }
}

async function save(queue: QueuedRequest[]): Promise<void> {
  await getOfflineStore().setItem(QUEUE_KEY, JSON.stringify(queue))
}

export async function enqueue(
  req: Omit<QueuedRequest, 'id' | 'createdAt'>,
): Promise<QueuedRequest> {
  const item: QueuedRequest = { ...req, id: genId(), createdAt: Date.now() }
  const queue = await getQueue()
  queue.push(item)
  await save(queue)
  await emit()
  return item
}

export async function removeFromQueue(id: string): Promise<void> {
  const queue = (await getQueue()).filter((i) => i.id !== id)
  await save(queue)
  await emit()
}

export async function clearQueue(): Promise<void> {
  await save([])
  await emit()
}

export async function getOutboxCount(): Promise<number> {
  return (await getQueue()).length
}

// ─── Sync metadata ───────────────────────────────────────────────────────────

/** Timestamp (ms) of the last successful contact with the server. */
export async function setLastSync(ts: number): Promise<void> {
  await getOfflineStore().setItem(META_LAST_SYNC, JSON.stringify(ts))
}

export async function getLastSync(): Promise<number | null> {
  const raw = await getOfflineStore().getItem(META_LAST_SYNC)
  if (!raw) return null
  try {
    return JSON.parse(raw) as number
  } catch {
    return null
  }
}

// ─── Local data inspector (for the Config screen) ────────────────────────────

export interface LocalCacheEntry {
  /** The API path this cache entry mirrors (e.g. "/users?pageSize=100"). */
  path: string
  /** When it was last refreshed from the server (ms), or null if unknown. */
  cachedAt: number | null
  /** Approximate decrypted size in bytes. */
  sizeBytes: number
}

export async function listCacheEntries(): Promise<LocalCacheEntry[]> {
  const store = getOfflineStore()
  const keys = await store.keys()
  const entries: LocalCacheEntry[] = []
  for (const k of keys) {
    if (!k.startsWith(CACHE_PREFIX)) continue
    const raw = await store.getItem(k)
    if (raw == null) continue
    let cachedAt: number | null = null
    try {
      cachedAt = (JSON.parse(raw) as { t?: number })?.t ?? null
    } catch {
      /* ignore */
    }
    entries.push({ path: k.slice(CACHE_PREFIX.length), cachedAt, sizeBytes: raw.length })
  }
  return entries
}

/** Remove all cached reads, the outbox, and sync metadata (not the session). */
export async function clearLocalData(): Promise<void> {
  const store = getOfflineStore()
  for (const k of await store.keys()) {
    if (k.startsWith(CACHE_PREFIX) || k === QUEUE_KEY || k === META_LAST_SYNC) {
      await store.removeItem(k)
    }
  }
  await emit()
}
