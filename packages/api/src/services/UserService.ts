import { UserRepository } from '../repositories/UserRepository'
import type { users } from '../db/schema'

type UserRow = typeof users.$inferSelect

/** Public-safe user shape (never leaks passwordHash). */
export type PublicUser = {
  id: string
  name: string
  email: string
  phone: string | null
  role: string
  isActive: boolean
  lastLoginAt: Date | null
  createdAt: Date
  updatedAt: Date
}

function toPublic(u: UserRow): PublicUser {
  const { passwordHash, ...rest } = u
  return rest
}

type CreateInput = {
  name: string
  email: string
  password: string
  phone?: string
  role?: 'user' | 'admin'
}

type UpdateInput = {
  name?: string
  email?: string
  password?: string
  phone?: string
  role?: 'user' | 'admin'
  isActive?: boolean
}

export class UserService {
  constructor(private userRepo: UserRepository) {}

  async list(opts: { search?: string; page: number; pageSize: number }) {
    const offset = (opts.page - 1) * opts.pageSize
    const [rows, total] = await Promise.all([
      this.userRepo.list({ search: opts.search, limit: opts.pageSize, offset }),
      this.userRepo.count(opts.search),
    ])
    return { data: rows.map(toPublic), total, page: opts.page, pageSize: opts.pageSize }
  }

  async getById(id: string) {
    const user = await this.userRepo.findById(id)
    if (!user) return { error: 'User not found', status: 404 } as const
    return { data: toPublic(user) } as const
  }

  async create(input: CreateInput) {
    if (await this.userRepo.existsByEmail(input.email)) {
      return { error: 'Email already registered', status: 409 } as const
    }
    const passwordHash = await Bun.password.hash(input.password, {
      algorithm: 'argon2id',
      memoryCost: 65536,
      timeCost: 3,
    })
    const user = await this.userRepo.create({
      name: input.name,
      email: input.email,
      passwordHash,
      phone: input.phone,
      role: input.role ?? 'user',
    })
    return { data: toPublic(user) } as const
  }

  async update(id: string, input: UpdateInput) {
    const existing = await this.userRepo.findById(id)
    if (!existing) return { error: 'User not found', status: 404 } as const

    if (input.email && input.email !== existing.email) {
      if (await this.userRepo.existsByEmail(input.email)) {
        return { error: 'Email already registered', status: 409 } as const
      }
    }

    const patch: Record<string, unknown> = {}
    if (input.name !== undefined) patch.name = input.name
    if (input.email !== undefined) patch.email = input.email
    if (input.phone !== undefined) patch.phone = input.phone
    if (input.role !== undefined) patch.role = input.role
    if (input.isActive !== undefined) patch.isActive = input.isActive
    if (input.password) {
      patch.passwordHash = await Bun.password.hash(input.password, {
        algorithm: 'argon2id',
        memoryCost: 65536,
        timeCost: 3,
      })
    }

    const updated = await this.userRepo.update(id, patch)
    if (!updated) return { error: 'User not found', status: 404 } as const
    return { data: toPublic(updated) } as const
  }

  async remove(id: string, currentUserId: string) {
    if (id === currentUserId) {
      return { error: 'You cannot delete your own account', status: 400 } as const
    }
    const ok = await this.userRepo.delete(id)
    if (!ok) return { error: 'User not found', status: 404 } as const
    return { data: { success: true } } as const
  }
}
