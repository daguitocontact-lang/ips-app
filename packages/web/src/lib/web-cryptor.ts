import type { Cryptor } from '@ips/shared/lib/crypto'

const SALT_KEY = 'ips.kdf.salt'
const PBKDF2_ITERATIONS = 210_000

function b64FromBytes(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function bytesFromB64(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Per-install random salt for password-based key derivation (non-secret). */
function getOrCreateSalt(): Uint8Array {
  const existing = window.localStorage.getItem(SALT_KEY)
  if (existing) return bytesFromB64(existing)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  window.localStorage.setItem(SALT_KEY, b64FromBytes(salt))
  return salt
}

/**
 * AES-GCM-256 cryptor with a key derived from the user's password via PBKDF2.
 * The key is a non-extractable CryptoKey held only in memory.
 */
export class WebCryptor implements Cryptor {
  private constructor(private readonly key: CryptoKey) {}

  static async fromPassword(password: string): Promise<WebCryptor> {
    const salt = getOrCreateSalt()
    const baseKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password) as BufferSource,
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )
    return new WebCryptor(key)
  }

  async encryptBytes(data: ArrayBuffer): Promise<ArrayBuffer> {
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, this.key, data)
    const out = new Uint8Array(iv.length + ct.byteLength)
    out.set(iv, 0)
    out.set(new Uint8Array(ct), iv.length)
    return out.buffer
  }

  async decryptBytes(data: ArrayBuffer): Promise<ArrayBuffer> {
    const buf = new Uint8Array(data)
    const iv = buf.slice(0, 12)
    const ct = buf.slice(12)
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, this.key, ct as BufferSource)
  }

  async encryptString(plain: string): Promise<string> {
    const buf = await this.encryptBytes(new TextEncoder().encode(plain).buffer as ArrayBuffer)
    return b64FromBytes(new Uint8Array(buf))
  }

  async decryptString(payload: string): Promise<string> {
    const buf = await this.decryptBytes(bytesFromB64(payload).buffer as ArrayBuffer)
    return new TextDecoder().decode(buf)
  }
}
