import { and, eq, gt, isNull } from 'drizzle-orm'
import { db } from '../db'
import { refreshTokens } from '../db/schema'

export class RefreshTokenRepository {
  async create(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
    userAgent?: string,
  ): Promise<void> {
    await db.insert(refreshTokens).values({ userId, tokenHash, expiresAt, userAgent })
  }

  /** Returns the row only if it exists, is not revoked, and is not expired. */
  async findByHash(tokenHash: string) {
    const [row] = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, new Date()),
        ),
      )
      .limit(1)
    return row ?? null
  }

  async revoke(tokenHash: string): Promise<void> {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.tokenHash, tokenHash))
  }
}
