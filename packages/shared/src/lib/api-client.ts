import { getOfflineStore } from './storage'
import {
  enqueue,
  getQueue,
  removeFromQueue,
  setLastSync,
  CACHE_PREFIX,
  type QueuedMethod,
} from './offline'

const DEFAULT_API_URL = 'http://localhost:3000'

function resolveApiUrl(): string {
  // Expo (Metro) injects process.env.EXPO_PUBLIC_API_URL at build time.
  // Web (Vite) injects it via the `define` block in vite.config.ts.
  const url =
    typeof process !== 'undefined' && process.env ? process.env.EXPO_PUBLIC_API_URL : undefined
  return url ?? DEFAULT_API_URL
}

const API_URL = resolveApiUrl()
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

let cachedToken: string | null = null
let cachedRefreshToken: string | null = null

export function setClientToken(token: string | null) {
  cachedToken = token
}
export function getClientToken(): string | null {
  return cachedToken
}
export function setClientRefreshToken(token: string | null) {
  cachedRefreshToken = token
}
export function getClientRefreshToken(): string | null {
  return cachedRefreshToken
}

type TokensRefreshedCallback = (accessToken: string, refreshToken: string) => void
type AuthFailedCallback = () => void

let onTokensRefreshed: TokensRefreshedCallback | null = null
let onAuthFailed: AuthFailedCallback | null = null

/** Persist new tokens after a transparent 401 refresh (wired by auth-stores). */
export function setOnTokensRefreshed(cb: TokensRefreshedCallback | null) {
  onTokensRefreshed = cb
}

/** Invoked when refresh itself fails (token expired/revoked) — clears session. */
export function setOnAuthFailed(cb: AuthFailedCallback | null) {
  onAuthFailed = cb
}

// ─── Offline support ─────────────────────────────────────────────────────────

/** Thrown when a write could not reach the API and was queued locally instead. */
export class OfflineQueuedError extends Error {
  readonly queued = true
  constructor(public readonly requestId: string) {
    super('Sin conexión: la operación se guardó localmente y se sincronizará luego.')
    this.name = 'OfflineQueuedError'
  }
}

const QUEUEABLE: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** A failure to reach the server at all (vs. an HTTP error response). */
function isConnectivityError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  // Browsers throw TypeError('Failed to fetch'); React Native throws
  // TypeError('Network request failed'); timeouts abort with AbortError.
  if (err instanceof TypeError) return true
  const name = (err as { name?: string } | null)?.name
  return name === 'AbortError'
}

async function cacheRead(key: string): Promise<unknown | undefined> {
  try {
    const raw = await getOfflineStore().getItem(CACHE_PREFIX + key)
    if (!raw) return undefined
    return (JSON.parse(raw) as { v: unknown }).v
  } catch {
    return undefined
  }
}

async function cacheWrite(key: string, value: unknown): Promise<void> {
  try {
    // Store the payload plus a timestamp so the Config screen can show when
    // each dataset was last refreshed.
    await getOfflineStore().setItem(CACHE_PREFIX + key, JSON.stringify({ v: value, t: Date.now() }))
  } catch {
    /* cache is best-effort */
  }
}

let refreshInFlight: Promise<string | null> | null = null

async function attemptRefresh(): Promise<string | null> {
  if (!cachedRefreshToken) return null
  if (refreshInFlight) return refreshInFlight

  const refreshToken = cachedRefreshToken
  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      })
      if (!res.ok) {
        cachedToken = null
        cachedRefreshToken = null
        onAuthFailed?.()
        return null
      }
      const data = (await res.json()) as { accessToken: string; refreshToken: string }
      cachedToken = data.accessToken
      cachedRefreshToken = data.refreshToken
      onTokensRefreshed?.(data.accessToken, data.refreshToken)
      return data.accessToken
    } catch {
      return null
    } finally {
      refreshInFlight = null
    }
  })()
  return refreshInFlight
}

async function request<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    params?: Record<string, string | number | boolean | undefined>
    timeoutMs?: number
    _retried?: boolean
    _noQueue?: boolean
  } = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    params,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
    _retried = false,
    _noQueue = false,
  } = options

  let queryString = ''
  if (params) {
    const entries = Object.entries(params).filter(
      (e): e is [string, string | number | boolean] => e[1] !== undefined,
    )
    if (entries.length > 0) {
      const sp = new URLSearchParams()
      for (const [key, value] of entries) sp.set(key, String(value))
      queryString = `?${sp.toString()}`
    }
  }

  const url = `${API_URL}${path}${queryString}`
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (cachedToken) headers['Authorization'] = `Bearer ${cachedToken}`

  const cacheKey = path + queryString
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    const rawText = await response.text()

    // Transparent token refresh on 401 (once). Skip for the auth endpoints
    // themselves to avoid loops on credential failures.
    if (
      response.status === 401 &&
      !_retried &&
      cachedRefreshToken &&
      path !== '/auth/refresh' &&
      path !== '/auth/login'
    ) {
      const newAccess = await attemptRefresh()
      if (newAccess) {
        return request<T>(path, { method, body, params, timeoutMs, _retried: true, _noQueue })
      }
    }

    if (!response.ok) {
      let errMsg: string | undefined
      try {
        const parsed = rawText ? JSON.parse(rawText) : null
        errMsg = parsed?.error
      } catch {
        /* not json */
      }
      throw new Error(errMsg ?? `Request failed with status ${response.status}`)
    }

    const data = (rawText ? JSON.parse(rawText) : null) as T

    // Mark a successful round-trip to the server (for the Config screen).
    void setLastSync(Date.now())

    // Cache successful reads so the data stays available offline.
    if (method === 'GET' && !path.startsWith('/auth')) {
      await cacheWrite(cacheKey, data)
    }

    return data
  } catch (err) {
    if (isConnectivityError(err)) {
      // Reads → serve last-known data from the local cache.
      if (method === 'GET') {
        const cached = await cacheRead(cacheKey)
        if (cached !== undefined) return cached as T
      } else if (QUEUEABLE.has(method) && !_noQueue && !path.startsWith('/auth')) {
        // Writes → persist to the outbox and replay on reconnect.
        const item = await enqueue({ method: method as QueuedMethod, path, body })
        throw new OfflineQueuedError(item.id)
      }
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}

// ─── Outbox sync ─────────────────────────────────────────────────────────────

export interface FlushResult {
  sent: number
  dropped: number
  remaining: number
}

/**
 * Replay queued writes in order. Stops at the first connectivity failure
 * (still offline). Drops items the server rejects with a 4xx/5xx so a single
 * poison request can't block the queue forever.
 */
export async function flushOutbox(): Promise<FlushResult> {
  const queue = await getQueue()
  let sent = 0
  let dropped = 0

  for (const item of queue) {
    try {
      await request(item.path, { method: item.method, body: item.body, _noQueue: true })
      await removeFromQueue(item.id)
      sent += 1
    } catch (err) {
      if (isConnectivityError(err)) break // still offline — try again later
      // Server rejected it (validation/conflict): drop to keep the queue moving.
      await removeFromQueue(item.id)
      dropped += 1
    }
  }

  const remaining = (await getQueue()).length
  return { sent, dropped, remaining }
}

/** Wire automatic flush-on-reconnect (web/desktop). Returns an unsubscribe fn. */
export function initOfflineSync(opts?: { onFlush?: (r: FlushResult) => void }): () => void {
  if (typeof window === 'undefined' || !window.addEventListener) return () => {}
  const handler = () => {
    void flushOutbox().then((r) => {
      if (r.sent > 0 || r.dropped > 0) opts?.onFlush?.(r)
    })
  }
  window.addEventListener('online', handler)
  // Attempt an initial drain in case we start up already online with a backlog.
  handler()
  return () => window.removeEventListener('online', handler)
}

export const apiClient = {
  get: <T>(path: string, params?: Record<string, string | number | boolean | undefined>) =>
    request<T>(path, { params }),
  post: <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
}
