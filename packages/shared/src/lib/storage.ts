/**
 * Pluggable async key-value storage used by the offline layer (outbox + read
 * cache). Each platform injects its own backend:
 *   - web/desktop: localStorage (wrap with `webStorageAdapter`)
 *   - mobile:      AsyncStorage (already matches the interface — inject directly)
 *
 * Defaults to an in-memory store so code works (within a session) even before a
 * platform store is wired.
 */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  /** Enumerate stored keys (used by the local-data inspector). */
  keys(): Promise<string[]>
}

const memory = new Map<string, string>()
const memoryStore: KeyValueStore = {
  async getItem(k) {
    return memory.has(k) ? memory.get(k)! : null
  },
  async setItem(k, v) {
    memory.set(k, v)
  },
  async removeItem(k) {
    memory.delete(k)
  },
  async keys() {
    return Array.from(memory.keys())
  },
}

let store: KeyValueStore = memoryStore

export function setOfflineStore(s: KeyValueStore): void {
  store = s
}

export function getOfflineStore(): KeyValueStore {
  return store
}

/** Wrap a synchronous web Storage (localStorage/sessionStorage) as a KeyValueStore. */
export function webStorageAdapter(storage: {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
  readonly length: number
  key(index: number): string | null
}): KeyValueStore {
  return {
    async getItem(k) {
      return storage.getItem(k)
    },
    async setItem(k, v) {
      storage.setItem(k, v)
    },
    async removeItem(k) {
      storage.removeItem(k)
    },
    async keys() {
      const out: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i)
        if (k) out.push(k)
      }
      return out
    },
  }
}
