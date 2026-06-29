import { create } from 'zustand'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  setClientToken,
  setClientRefreshToken,
  setOnTokensRefreshed,
  setOnAuthFailed,
} from '@ips/shared/lib/api-client'
import type { AuthUser } from '@ips/shared'

const STORAGE_KEY = 'ips.auth'

type AuthState = {
  user: AuthUser | null
  token: string | null
  refreshToken: string | null
  isHydrated: boolean
  hydrate: () => Promise<void>
  setSession: (user: AuthUser, token: string, refreshToken?: string | null) => Promise<void>
  logout: () => Promise<void>
}

async function persist(user: AuthUser | null, token: string | null, refreshToken: string | null) {
  if (!user || !token) {
    await AsyncStorage.removeItem(STORAGE_KEY)
    return
  }
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ user, token, refreshToken }))
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  refreshToken: null,
  isHydrated: false,
  hydrate: async () => {
    setOnTokensRefreshed((accessToken, newRefresh) => {
      const current = get()
      if (!current.user) return
      void persist(current.user, accessToken, newRefresh)
      set({ token: accessToken, refreshToken: newRefresh })
    })
    setOnAuthFailed(() => {
      void persist(null, null, null)
      setClientToken(null)
      setClientRefreshToken(null)
      set({ user: null, token: null, refreshToken: null })
    })

    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as {
          user: AuthUser
          token: string
          refreshToken?: string | null
        }
        setClientToken(parsed.token)
        setClientRefreshToken(parsed.refreshToken ?? null)
        set({ user: parsed.user, token: parsed.token, refreshToken: parsed.refreshToken ?? null })
      }
    } catch {
      /* ignore corrupt storage */
    } finally {
      set({ isHydrated: true })
    }
  },
  setSession: async (user, token, refreshToken = null) => {
    await persist(user, token, refreshToken)
    setClientToken(token)
    setClientRefreshToken(refreshToken)
    set({ user, token, refreshToken })
  },
  logout: async () => {
    await persist(null, null, null)
    setClientToken(null)
    setClientRefreshToken(null)
    set({ user: null, token: null, refreshToken: null })
  },
}))
