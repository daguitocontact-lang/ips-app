import { useCallback, useEffect, useState } from 'react'
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { apiClient } from '@ips/shared/lib/api-client'
import type { User, UserRole, CreateUserInput, UpdateUserInput } from '@ips/shared'
import { useAuthStore } from '../src/stores/auth-store'

type ListResponse = { data: User[]; total: number }

export default function UsersScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const logout = useAuthStore((s) => s.logout)
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalUser, setModalUser] = useState<User | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await apiClient.get<ListResponse>('/users', { pageSize: 100 })
      setUsers(res.data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los usuarios.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchUsers()
  }, [fetchUsers])

  const onDelete = (user: User) => {
    Alert.alert('Eliminar usuario', `¿Eliminar a ${user.name}?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            await apiClient.delete(`/users/${user.id}`)
            void fetchUsers()
          } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'No se pudo eliminar.')
          }
        },
      },
    ])
  }

  const openCreate = () => {
    setModalUser(null)
    setModalOpen(true)
  }
  const openEdit = (user: User) => {
    setModalUser(user)
    setModalOpen(true)
  }
  const closeModal = (didChange: boolean) => {
    setModalOpen(false)
    if (didChange) void fetchUsers()
  }

  const onLogout = async () => {
    await logout()
    router.replace('/login')
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Usuarios</Text>
          <Text style={styles.subtitle}>{users.length} en total</Text>
        </View>
        <Pressable onPress={onLogout} hitSlop={8}>
          <Text style={styles.logout}>Salir</Text>
        </Pressable>
      </View>

      <Pressable style={styles.addButton} onPress={openCreate}>
        <Text style={styles.addButtonText}>+ Nuevo usuario</Text>
      </Pressable>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {loading ? (
        <ActivityIndicator color="#D4A76A" style={{ marginTop: 32 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(u) => u.id}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24, gap: 10 }}
          ListEmptyComponent={<Text style={styles.empty}>No hay usuarios.</Text>}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{item.name}</Text>
                <Text style={styles.rowEmail}>{item.email}</Text>
                <View style={styles.rowMeta}>
                  <View style={[styles.badge, item.role === 'admin' ? styles.badgeAdmin : styles.badgeUser]}>
                    <Text style={item.role === 'admin' ? styles.badgeAdminText : styles.badgeUserText}>
                      {item.role === 'admin' ? 'Admin' : 'Usuario'}
                    </Text>
                  </View>
                  {!item.isActive && (
                    <View style={[styles.badge, styles.badgeInactive]}>
                      <Text style={styles.badgeInactiveText}>Inactivo</Text>
                    </View>
                  )}
                </View>
              </View>
              <View style={styles.rowActions}>
                <Pressable onPress={() => openEdit(item)} hitSlop={6}>
                  <Text style={styles.actionEdit}>Editar</Text>
                </Pressable>
                <Pressable onPress={() => onDelete(item)} hitSlop={6}>
                  <Text style={styles.actionDelete}>Eliminar</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      )}

      <Modal visible={modalOpen} animationType="slide" transparent onRequestClose={() => closeModal(false)}>
        <UserForm user={modalUser} onClose={closeModal} />
      </Modal>
    </View>
  )
}

function UserForm({ user, onClose }: { user: User | null; onClose: (changed: boolean) => void }) {
  const isEdit = Boolean(user)
  const [name, setName] = useState(user?.name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>(user?.role ?? 'user')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setError(null)
    setSaving(true)
    try {
      if (isEdit && user) {
        const patch: UpdateUserInput = { name, email, phone, role }
        if (password) patch.password = password
        await apiClient.put(`/users/${user.id}`, patch)
      } else {
        const body: CreateUserInput = { name, email, phone, role, password }
        await apiClient.post('/users', body)
      }
      onClose(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setSaving(false)
    }
  }

  const disabled = saving || !name || !email || (!isEdit && password.length < 8)

  return (
    <View style={styles.modalOverlay}>
      <View style={styles.modal}>
        <Text style={styles.modalTitle}>{isEdit ? 'Editar usuario' : 'Nuevo usuario'}</Text>

        <Field label="Nombre" value={name} onChangeText={setName} />
        <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <Field label="Teléfono" value={phone} onChangeText={setPhone} />
        <Field
          label={isEdit ? 'Contraseña (vacío = sin cambio)' : 'Contraseña (mín. 8)'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <Text style={styles.label}>Rol</Text>
        <View style={styles.roleRow}>
          {(['user', 'admin'] as UserRole[]).map((r) => (
            <Pressable
              key={r}
              style={[styles.roleChip, role === r && styles.roleChipActive]}
              onPress={() => setRole(r)}
            >
              <Text style={role === r ? styles.roleChipTextActive : styles.roleChipText}>
                {r === 'admin' ? 'Admin' : 'Usuario'}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.modalActions}>
          <Pressable onPress={() => onClose(false)} style={styles.modalCancel}>
            <Text style={styles.modalCancelText}>Cancelar</Text>
          </Pressable>
          <Pressable
            onPress={save}
            disabled={disabled}
            style={[styles.modalSave, disabled && styles.buttonDisabled]}
          >
            <Text style={styles.modalSaveText}>{saving ? 'Guardando…' : 'Guardar'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  )
}

function Field({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#8A7A6A" {...props} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0F0B06', paddingHorizontal: 18 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: { color: '#FAF6F0', fontSize: 26, fontWeight: '700' },
  subtitle: { color: '#B9A890', fontSize: 13, marginTop: 2 },
  logout: { color: '#D4A76A', fontWeight: '600', fontSize: 14 },
  addButton: {
    backgroundColor: '#D4A76A',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  addButtonText: { color: '#1A1209', fontWeight: '700', fontSize: 14 },
  error: { color: '#F87171', fontSize: 13, marginBottom: 8 },
  empty: { color: '#8A7A6A', textAlign: 'center', marginTop: 40 },
  row: {
    flexDirection: 'row',
    backgroundColor: '#1A1410',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    padding: 14,
    gap: 12,
  },
  rowName: { color: '#FAF6F0', fontSize: 15, fontWeight: '600' },
  rowEmail: { color: '#8A7A6A', fontSize: 12, marginTop: 2 },
  rowMeta: { flexDirection: 'row', gap: 6, marginTop: 8 },
  rowActions: { justifyContent: 'space-between', alignItems: 'flex-end' },
  actionEdit: { color: '#D4A76A', fontSize: 13, fontWeight: '600' },
  actionDelete: { color: '#F87171', fontSize: 13, fontWeight: '600' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeAdmin: { backgroundColor: 'rgba(212,167,106,0.16)' },
  badgeAdminText: { color: '#D4A76A', fontSize: 11, fontWeight: '600' },
  badgeUser: { backgroundColor: '#241C15' },
  badgeUserText: { color: '#B9A890', fontSize: 11, fontWeight: '600' },
  badgeInactive: { backgroundColor: 'rgba(239,68,68,0.12)' },
  badgeInactiveText: { color: '#F87171', fontSize: 11, fontWeight: '600' },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modal: {
    backgroundColor: '#1A1410',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    padding: 24,
    gap: 12,
  },
  modalTitle: { color: '#FAF6F0', fontSize: 20, fontWeight: '700', marginBottom: 4 },
  field: { gap: 6 },
  label: { color: '#B9A890', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.1 },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    backgroundColor: '#0F0B06',
    color: '#FAF6F0',
    paddingHorizontal: 14,
    fontSize: 15,
  },
  roleRow: { flexDirection: 'row', gap: 8 },
  roleChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212,167,106,0.14)',
    alignItems: 'center',
  },
  roleChipActive: { backgroundColor: 'rgba(212,167,106,0.16)', borderColor: '#D4A76A' },
  roleChipText: { color: '#B9A890', fontWeight: '600' },
  roleChipTextActive: { color: '#D4A76A', fontWeight: '700' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
  modalCancel: { paddingVertical: 11, paddingHorizontal: 16 },
  modalCancelText: { color: '#B9A890', fontWeight: '600' },
  modalSave: {
    backgroundColor: '#D4A76A',
    paddingVertical: 11,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  modalSaveText: { color: '#1A1209', fontWeight: '700' },
  buttonDisabled: { opacity: 0.5 },
})
