import { bearer } from '@elysiajs/bearer'
import { jwt } from '@elysiajs/jwt'
import { eq } from 'drizzle-orm'
import { db } from '../db'
import { users as usersTable } from '../db/schema'

export type User = typeof usersTable.$inferSelect

export const bearerPlugin = bearer()

// Access token: short-lived (15 minutes)
export const accessJwtPlugin = jwt({
  name: 'jwt',
  secret: process.env.JWT_SECRET!,
  exp: '15m',
})

// Keep a `jwtPlugin` alias for controllers that guard routes.
export const jwtPlugin = accessJwtPlugin

function resolveRefreshSecret(): string {
  if (process.env.JWT_REFRESH_SECRET) return process.env.JWT_REFRESH_SECRET
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_REFRESH_SECRET must be set in production')
  }
  return `${process.env.JWT_SECRET!}:refresh`
}

// Refresh token: long-lived (30 days) with a separate secret
export const refreshJwtPlugin = jwt({
  name: 'refreshJwt',
  secret: resolveRefreshSecret(),
  exp: '30d',
})

/** Verify an access token and load the (active) user it belongs to. */
export async function resolveUser(
  jwtInstance: { verify: (t: string) => Promise<any> },
  token: string | undefined,
): Promise<User | null> {
  if (!token) return null

  const payload = await jwtInstance.verify(token)
  if (!payload) return null

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, payload.sub as string))
    .limit(1)

  if (!user || !user.isActive) return null
  return user
}
