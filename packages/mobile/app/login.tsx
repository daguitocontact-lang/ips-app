import { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { useRouter } from 'expo-router'
import { apiClient } from '@ips/shared/lib/api-client'
import type { AuthResponse } from '@ips/shared'
import { useAuthStore } from '../src/stores/auth-store'

export default function LoginScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const setSession = useAuthStore((s) => s.setSession)
  const router = useRouter()

  const submit = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const res = await apiClient.post<AuthResponse>('/auth/login', { email, password })
      await setSession(res.user, res.accessToken, res.refreshToken)
      router.replace('/users')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setSubmitting(false)
    }
  }

  const disabled = submitting || !email || !password

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.card}>
        <View style={styles.brand}>
          <View style={styles.brandDot}>
            <Text style={styles.brandDotText}>IPS</Text>
          </View>
          <Text style={styles.brandText}>IPS App</Text>
        </View>

        <Text style={styles.title}>Iniciar sesión</Text>

        <View style={styles.field}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            placeholder="admin@ips.app"
            placeholderTextColor="#8A7A6A"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Contraseña</Text>
          <TextInput
            style={styles.input}
            placeholder="••••••••"
            placeholderTextColor="#8A7A6A"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          style={[styles.button, disabled && styles.buttonDisabled]}
          onPress={submit}
          disabled={disabled}
        >
          <Text style={styles.buttonText}>{submitting ? 'Ingresando…' : 'Ingresar'}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0F0B06' },
  card: {
    backgroundColor: '#1A1410',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    padding: 28,
    gap: 18,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandDot: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#D4A76A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandDotText: { color: '#1A1209', fontWeight: '800', fontSize: 12 },
  brandText: { color: '#FAF6F0', fontWeight: '700', fontSize: 16 },
  title: { color: '#FAF6F0', fontSize: 24, fontWeight: '700' },
  field: { gap: 6 },
  label: {
    color: '#B9A890',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  input: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    backgroundColor: '#0F0B06',
    color: '#FAF6F0',
    paddingHorizontal: 14,
    fontSize: 15,
  },
  error: { color: '#F87171', fontSize: 13 },
  button: {
    height: 46,
    borderRadius: 10,
    backgroundColor: '#D4A76A',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#1A1209', fontWeight: '700', fontSize: 15 },
})
