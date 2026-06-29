import { and, desc, eq, ilike, or, sql } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'

type User = typeof users.$inferSelect
type InsertUser = typeof users.$inferInsert

export class UserRepository {
  async findById(id: string): Promise<User | null> {
    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1)
    return user ?? null
  }

  async findByEmail(email: string): Promise<User | null> {
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
    return user ?? null
  }

  async existsByEmail(email: string): Promise<boolean> {
    const result = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
    return result.length > 0
  }

  /** Paginated list with optional free-text search over name/email. */
  async list(opts: { search?: string; limit: number; offset: number }): Promise<User[]> {
    const where = opts.search
      ? or(ilike(users.name, `%${opts.search}%`), ilike(users.email, `%${opts.search}%`))
      : undefined
    return db
      .select()
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(opts.limit)
      .offset(opts.offset)
  }

  async count(search?: string): Promise<number> {
    const where = search
      ? or(ilike(users.name, `%${search}%`), ilike(users.email, `%${search}%`))
      : undefined
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users).where(where)
    return row?.count ?? 0
  }

  async create(data: InsertUser): Promise<User> {
    const [user] = await db.insert(users).values(data).returning()
    return user
  }

  async update(id: string, data: Partial<InsertUser>): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning()
    return user ?? null
  }

  async delete(id: string): Promise<boolean> {
    const deleted = await db.delete(users).where(eq(users.id, id)).returning({ id: users.id })
    return deleted.length > 0
  }

  async updateLastLogin(id: string): Promise<void> {
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, id))
  }
}
