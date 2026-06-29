import './styles.css'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { setOfflineStore, webStorageAdapter } from '@ips/shared/lib/storage'
import { encryptedKeyValueStore, encryptedBlobStore } from '@ips/shared/lib/crypto'
import { setBlobStore } from '@ips/shared/lib/blob-store'
import { initOfflineSync } from '@ips/shared/lib/api-client'
import { IdbBlobStore } from './lib/idb-blob-store'
import { App } from './App'
import { useAuthStore } from './stores/auth-store'

// Offline layer, encrypted at rest (AES-GCM). The cache + outbox live in
// localStorage; heavy files (PDFs/images) in IndexedDB. Both are wrapped by the
// encrypting decorators — nothing is written in plaintext, and reads/writes
// only work once the user unlocks (key derived from password at login).
setOfflineStore(encryptedKeyValueStore(webStorageAdapter(window.localStorage)))
setBlobStore(encryptedBlobStore(new IdbBlobStore()))
initOfflineSync()

// Restore any saved session + wire token-refresh callbacks before first render.
useAuthStore.getState().hydrate()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root element')

createRoot(root).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
