import { create } from 'zustand'
import {
  setClientToken,
  setClientRefreshToken,
  setOnTokensRefreshed,
  setOnAuthFailed,
} from '@ips/shared/lib/api-client'
import type { AuthUser } from '@ips/shared'

type AuthState = {
  user: AuthUser | null
  token: string | null
  refreshToken: string | null
  hydrate: () => void
  setSession: (user: AuthUser, token: string, refreshToken?: string | null) => void
  logout: () => void
}

const STORAGE_KEY = 'ips.auth'

function persist(user: AuthUser | null, token: string | null, refreshToken: string | null) {
  if (typeof window === 'undefined') return
  if (!user || !token) {
    window.localStorage.removeItem(STORAGE_KEY)
    return
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ user, token, refreshToken }))
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  refreshToken: null,
  hydrate: () => {
    // Wire refresh callbacks regardless of whether a session exists, so future
    // logins also benefit from transparent token refresh.
    setOnTokensRefreshed((accessToken, newRefresh) => {
      const current = get()
      if (!current.user) return
      persist(current.user, accessToken, newRefresh)
      set({ token: accessToken, refreshToken: newRefresh })
    })
    setOnAuthFailed(() => {
      persist(null, null, null)
      setClientToken(null)
      setClientRefreshToken(null)
      set({ user: null, token: null, refreshToken: null })
    })

    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null
    if (!raw) return
    try {
      const parsed = JSON.parse(raw) as {
        user: AuthUser
        token: string
        refreshToken?: string | null
      }
      setClientToken(parsed.token)
      setClientRefreshToken(parsed.refreshToken ?? null)
      set({ user: parsed.user, token: parsed.token, refreshToken: parsed.refreshToken ?? null })
    } catch {
      /* ignore corrupt storage */
    }
  },
  setSession: (user, token, refreshToken = null) => {
    persist(user, token, refreshToken)
    setClientToken(token)
    setClientRefreshToken(refreshToken)
    set({ user, token, refreshToken })
  },
  logout: () => {
    persist(null, null, null)
    setClientToken(null)
    setClientRefreshToken(null)
    set({ user: null, token: null, refreshToken: null })
  },
}))
