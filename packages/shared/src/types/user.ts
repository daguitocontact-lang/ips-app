export type UserRole = 'user' | 'admin'

/** A user as returned by the API (timestamps serialized to ISO strings). */
export interface User {
  id: string
  name: string
  email: string
  phone: string | null
  role: UserRole
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
}

/** Compact user shape embedded in auth responses. */
export interface AuthUser {
  id: string
  name: string
  email: string
  role: UserRole
}

/** Payload to create a user (admin CRUD). */
export interface CreateUserInput {
  name: string
  email: string
  password: string
  phone?: string
  role?: UserRole
}

/** Payload to update a user (admin CRUD). All fields optional. */
export interface UpdateUserInput {
  name?: string
  email?: string
  password?: string
  phone?: string
  role?: UserRole
  isActive?: boolean
}
