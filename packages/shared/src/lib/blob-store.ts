/**
 * Binary local storage for heavy files (PDFs, large images) that must stay
 * available offline. localStorage/AsyncStorage can't hold these, so each
 * platform injects a real binary backend:
 *   - web/desktop: IndexedDB (stores Blobs, hundreds of MB)
 *   - mobile:      expo-file-system (writes to the app's document directory)
 *
 * Two capabilities:
 *   1. getCachedFileUrl()  — read-through cache: download a remote file once,
 *      serve the local copy thereafter (and while offline).
 *   2. upload outbox       — queue file uploads made while offline and replay
 *      them (as multipart/form-data) on reconnect.
 */
import { getClientToken } from './api-client'
import { getOfflineStore } from './storage'

export interface BlobStore {
  put(key: string, data: Blob, contentType?: string): Promise<void>
  get(key: string): Promise<Blob | null>
  /** A URL usable in <img src>/<iframe src>: object URL (web) or file:// (mobile). */
  getObjectUrl(key: string): Promise<string | null>
  delete(key: string): Promise<void>
  has(key: string): Promise<boolean>
  keys(): Promise<string[]>
}

let store: BlobStore | null = null

export function setBlobStore(s: BlobStore): void {
  store = s
}

export function hasBlobStore(): boolean {
  return store !== null
}

export function getBlobStore(): BlobStore {
  if (!store) throw new Error('No BlobStore configured — call setBlobStore() at startup.')
  return store
}

// ─── Read-through file cache ─────────────────────────────────────────────────

/**
 * Return a local URL for a remote file, downloading + caching it on first
 * access. Offline: returns the cached copy if present, else null.
 */
export async function getCachedFileUrl(
  remoteUrl: string,
  opts?: { key?: string; auth?: boolean },
): Promise<string | null> {
  const s = getBlobStore()
  const key = opts?.key ?? remoteUrl

  if (await s.has(key)) return s.getObjectUrl(key)

  try {
    const headers: Record<string, string> = {}
    if (opts?.auth !== false) {
      const token = getClientToken()
      if (token) headers['Authorization'] = `Bearer ${token}`
    }
    const res = await fetch(remoteUrl, { headers })
    if (!res.ok) return null
    const blob = await res.blob()
    await s.put(key, blob, blob.type)
    return s.getObjectUrl(key)
  } catch {
    return null // offline and not cached
  }
}

/** Proactively cache a file for offline use (e.g. right after upload). */
export async function precacheFile(key: string, data: Blob): Promise<void> {
  await getBlobStore().put(key, data, data.type)
}

// ─── Local files inspector (for the Config screen) ───────────────────────────

export interface LocalBlob {
  key: string
  sizeBytes: number
}

export async function listBlobs(): Promise<LocalBlob[]> {
  if (!hasBlobStore()) return []
  const s = getBlobStore()
  const out: LocalBlob[] = []
  for (const key of await s.keys()) {
    const blob = await s.get(key)
    out.push({ key, sizeBytes: blob ? blob.size : 0 })
  }
  return out
}

export async function clearBlobs(): Promise<void> {
  if (!hasBlobStore()) return
  const s = getBlobStore()
  for (const key of await s.keys()) await s.delete(key)
}

// ─── Upload outbox (offline file uploads) ────────────────────────────────────

const UPLOAD_QUEUE_KEY = 'ips.uploadOutbox'

export interface QueuedUpload {
  id: string
  url: string
  method: 'POST' | 'PUT'
  /** Key of the blob held in the BlobStore. */
  blobKey: string
  fileField: string
  filename: string
  /** Extra form fields sent alongside the file. */
  fields?: Record<string, string>
  createdAt: number
  label?: string
}

function genId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export async function getUploadQueue(): Promise<QueuedUpload[]> {
  const raw = await getOfflineStore().getItem(UPLOAD_QUEUE_KEY)
  if (!raw) return []
  try {
    return JSON.parse(raw) as QueuedUpload[]
  } catch {
    return []
  }
}

async function saveUploadQueue(q: QueuedUpload[]): Promise<void> {
  await getOfflineStore().setItem(UPLOAD_QUEUE_KEY, JSON.stringify(q))
}

/**
 * Store the file locally and queue its upload. Returns the blob key so the UI
 * can reference the local copy immediately (optimistic preview).
 */
export async function queueUpload(input: {
  url: string
  method?: 'POST' | 'PUT'
  file: Blob
  fileField?: string
  filename: string
  fields?: Record<string, string>
  label?: string
}): Promise<QueuedUpload> {
  const blobKey = `upload:${genId()}`
  await getBlobStore().put(blobKey, input.file, input.file.type)
  const item: QueuedUpload = {
    id: genId(),
    url: input.url,
    method: input.method ?? 'POST',
    blobKey,
    fileField: input.fileField ?? 'file',
    filename: input.filename,
    fields: input.fields,
    createdAt: Date.now(),
    label: input.label,
  }
  const q = await getUploadQueue()
  q.push(item)
  await saveUploadQueue(q)
  return item
}

export interface UploadFlushResult {
  sent: number
  dropped: number
  remaining: number
}

/** Replay queued uploads as multipart/form-data. Stops while still offline. */
export async function flushUploads(): Promise<UploadFlushResult> {
  const queue = await getUploadQueue()
  const store_ = getBlobStore()
  let sent = 0
  let dropped = 0

  for (const item of queue) {
    const blob = await store_.get(item.blobKey)
    if (!blob) {
      // Blob vanished — can't replay; drop it.
      await removeUpload(item.id)
      dropped += 1
      continue
    }
    try {
      const form = new FormData()
      form.append(item.fileField, blob, item.filename)
      for (const [k, v] of Object.entries(item.fields ?? {})) form.append(k, v)

      const headers: Record<string, string> = {}
      const token = getClientToken()
      if (token) headers['Authorization'] = `Bearer ${token}`

      const res = await fetch(item.url, { method: item.method, headers, body: form })
      if (!res.ok) {
        // Server rejected — drop to keep the queue moving.
        await removeUpload(item.id)
        await store_.delete(item.blobKey)
        dropped += 1
        continue
      }
      await removeUpload(item.id)
      await store_.delete(item.blobKey)
      sent += 1
    } catch (err) {
      // Connectivity failure → still offline, stop and retry later.
      const name = (err as { name?: string } | null)?.name
      if (err instanceof TypeError || name === 'AbortError') break
      await removeUpload(item.id)
      await store_.delete(item.blobKey)
      dropped += 1
    }
  }

  const remaining = (await getUploadQueue()).length
  return { sent, dropped, remaining }
}

async function removeUpload(id: string): Promise<void> {
  const q = (await getUploadQueue()).filter((i) => i.id !== id)
  await saveUploadQueue(q)
}
