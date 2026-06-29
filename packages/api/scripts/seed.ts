/**
 * Seed the database with an admin user and a few sample users.
 * Idempotent: skips users whose email already exists.
 *
 *   bun run db:seed
 */
import { db } from '../src/db'
import { users } from '../src/db/schema'
import { eq } from 'drizzle-orm'

async function ensureUser(input: {
  name: string
  email: string
  password: string
  role: 'user' | 'admin'
  phone?: string
}) {
  const [existing] = await db.select().from(users).where(eq(users.email, input.email)).limit(1)
  if (existing) {
    console.log(`• ${input.email} already exists — skipping`)
    return
  }
  const passwordHash = await Bun.password.hash(input.password, {
    algorithm: 'argon2id',
    memoryCost: 65536,
    timeCost: 3,
  })
  await db.insert(users).values({
    name: input.name,
    email: input.email,
    passwordHash,
    role: input.role,
    phone: input.phone,
  })
  console.log(`✓ created ${input.role}: ${input.email}`)
}

async function main() {
  console.log('Seeding database...')
  await ensureUser({
    name: 'Admin',
    email: 'admin@ips.app',
    password: 'admin1234',
    role: 'admin',
  })
  await ensureUser({
    name: 'Ana López',
    email: 'ana@ips.app',
    password: 'user1234',
    role: 'user',
    phone: '+57 300 000 0001',
  })
  await ensureUser({
    name: 'Carlos Pérez',
    email: 'carlos@ips.app',
    password: 'user1234',
    role: 'user',
    phone: '+57 300 000 0002',
  })
  console.log('Seed complete.')
  process.exit(0)
}

main().catch((err) => {
  console.error('Seed failed:', err)
  process.exit(1)
})
