import type { BlobStore } from '@ips/shared/lib/blob-store'

/**
 * IndexedDB-backed BlobStore for web/desktop. Holds the (already-encrypted)
 * file bytes; can store hundreds of MB, unlike localStorage. Encryption is
 * applied by the `encryptedBlobStore` decorator that wraps this.
 */
const DB_NAME = 'ips-blobs'
const STORE = 'files'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const req = fn(t.objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export class IdbBlobStore implements BlobStore {
  async put(key: string, data: Blob): Promise<void> {
    await tx('readwrite', (s) => s.put(data, key))
  }

  async get(key: string): Promise<Blob | null> {
    const result = await tx<Blob | undefined>('readonly', (s) => s.get(key))
    return result ?? null
  }

  async getObjectUrl(key: string): Promise<string | null> {
    const blob = await this.get(key)
    return blob ? URL.createObjectURL(blob) : null
  }

  async delete(key: string): Promise<void> {
    await tx('readwrite', (s) => s.delete(key))
  }

  async has(key: string): Promise<boolean> {
    const count = await tx<number>('readonly', (s) => s.count(key))
    return count > 0
  }

  async keys(): Promise<string[]> {
    const result = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())
    return result.map(String)
  }
}
