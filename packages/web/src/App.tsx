import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './Login'
import { AdminLayout } from './admin/AdminLayout'
import Users from './admin/Users'
import Config from './admin/Config'
import { RequireAdmin } from './RequireAdmin'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/admin/users" replace />} />
      <Route path="/login" element={<Login />} />
      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<Users />} />
        <Route path="config" element={<Config />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
