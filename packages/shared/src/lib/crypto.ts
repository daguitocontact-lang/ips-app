/**
 * Encryption-at-rest for all locally persisted data (read cache, outbox, and
 * heavy files). A platform supplies a concrete `Cryptor` (web: Web Crypto
 * AES-GCM; mobile: a native crypto lib). The key is derived from the user's
 * password at unlock time and held only in memory — never persisted.
 *
 * When locked (no active cryptor), persistence is disabled: reads miss and
 * writes are dropped, so sensitive data is never written in plaintext.
 */
import type { KeyValueStore } from './storage'
import type { BlobStore } from './blob-store'

export interface Cryptor {
  encryptString(plain: string): Promise<string>
  decryptString(payload: string): Promise<string>
  encryptBytes(data: ArrayBuffer): Promise<ArrayBuffer>
  decryptBytes(data: ArrayBuffer): Promise<ArrayBuffer>
}

// ─── Active key registry (the in-memory "unlocked" state) ────────────────────
let active: Cryptor | null = null

export function setActiveCryptor(c: Cryptor | null): void {
  active = c
}

export function getActiveCryptor(): Cryptor | null {
  return active
}

/** True once the user has unlocked local storage (key derived). */
export function isUnlocked(): boolean {
  return active !== null
}

// ─── Encrypting decorators ───────────────────────────────────────────────────

/**
 * Wrap a KeyValueStore so values are AES-GCM encrypted at rest. Without an
 * active cryptor, reads return null and writes are no-ops (never plaintext).
 */
export function encryptedKeyValueStore(base: KeyValueStore): KeyValueStore {
  return {
    async getItem(key) {
      const raw = await base.getItem(key)
      if (raw == null) return null
      const c = active
      if (!c) return null // locked → treat as cache miss
      try {
        return await c.decryptString(raw)
      } catch {
        return null
      }
    },
    async setItem(key, value) {
      const c = active
      if (!c) return // locked → refuse to persist plaintext
      await base.setItem(key, await c.encryptString(value))
    },
    async removeItem(key) {
      await base.removeItem(key)
    },
    async keys() {
      return base.keys() // keys are not encrypted, only values
    },
  }
}

/**
 * Wrap a BlobStore so file bytes are AES-GCM encrypted at rest. `getObjectUrl`
 * decrypts into a fresh object URL (web/desktop). Locked → reads miss, writes throw.
 */
export function encryptedBlobStore(base: BlobStore): BlobStore {
  const decrypted = async (key: string): Promise<Blob | null> => {
    const stored = await base.get(key)
    if (!stored) return null
    const c = active
    if (!c) return null
    try {
      const buf = await c.decryptBytes(await stored.arrayBuffer())
      return new Blob([buf])
    } catch {
      return null
    }
  }

  return {
    async put(key, data, _contentType) {
      const c = active
      if (!c) throw new Error('Almacenamiento bloqueado: iniciá sesión para cifrar y guardar archivos.')
      const enc = await c.encryptBytes(await data.arrayBuffer())
      // Persist the original content-type alongside so getObjectUrl can restore it.
      const ct = data.type || 'application/octet-stream'
      const tagged = new Blob([new TextEncoder().encode(ct + '\n'), enc])
      await base.put(key, tagged, 'application/octet-stream')
    },
    async get(key) {
      const blob = await decrypted(key)
      if (!blob) return null
      return splitContentType(blob).then((r) => r.blob)
    },
    async getObjectUrl(key) {
      const blob = await decrypted(key)
      if (!blob) return null
      if (typeof URL === 'undefined' || !URL.createObjectURL) return null
      const { blob: real } = await splitContentType(blob)
      return URL.createObjectURL(real)
    },
    async delete(key) {
      await base.delete(key)
    },
    async has(key) {
      return base.has(key)
    },
    async keys() {
      return base.keys()
    },
  }
}

/** Recover the content-type prefix written by the encrypting put(). */
async function splitContentType(blob: Blob): Promise<{ contentType: string; blob: Blob }> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  const nl = buf.indexOf(10) // '\n'
  if (nl < 0 || nl > 128) return { contentType: 'application/octet-stream', blob }
  const contentType = new TextDecoder().decode(buf.slice(0, nl))
  return { contentType, blob: new Blob([buf.slice(nl + 1)], { type: contentType }) }
}
