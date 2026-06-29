import { createHash, randomBytes } from 'crypto'
import { UserRepository } from '../repositories/UserRepository'
import { RefreshTokenRepository } from '../repositories/RefreshTokenRepository'

type JwtSigner = {
  sign: (payload: Record<string, any>) => Promise<string>
  verify: (token: string) => Promise<any>
}

export type TokenPair = { accessToken: string; refreshToken: string }

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000

export class AuthService {
  constructor(
    private userRepo: UserRepository,
    private refreshTokenRepo: RefreshTokenRepository = new RefreshTokenRepository(),
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex')
  }

  async generateTokenPair(
    accessJwt: JwtSigner,
    refreshJwt: JwtSigner,
    user: { id: string; role: string },
    opts?: { userAgent?: string },
  ): Promise<TokenPair> {
    const accessToken = await accessJwt.sign({ sub: user.id, role: user.role, type: 'access' })

    // Unique jti so successive refreshes within the same second hash uniquely.
    const jti = randomBytes(16).toString('hex')
    const refreshToken = await refreshJwt.sign({
      sub: user.id,
      role: user.role,
      type: 'refresh',
      jti,
    })

    const expiresAt = new Date(Date.now() + REFRESH_TTL_MS)
    await this.refreshTokenRepo.create(user.id, this.hashToken(refreshToken), expiresAt, opts?.userAgent)

    return { accessToken, refreshToken }
  }

  async register(email: string, password: string, name: string) {
    if (await this.userRepo.existsByEmail(email)) {
      return { error: 'Email already registered', status: 409 } as const
    }

    const passwordHash = await Bun.password.hash(password, {
      algorithm: 'argon2id',
      memoryCost: 65536,
      timeCost: 3,
    })

    const user = await this.userRepo.create({ email, passwordHash, name })
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role } } as const
  }

  async login(email: string, password: string) {
    const user = await this.userRepo.findByEmail(email)
    if (!user) return { error: 'Invalid credentials', status: 401 } as const

    const valid = await Bun.password.verify(password, user.passwordHash)
    if (!valid) return { error: 'Invalid credentials', status: 401 } as const

    if (!user.isActive) return { error: 'Account disabled', status: 403 } as const

    await this.userRepo.updateLastLogin(user.id)
    return { user: { id: user.id, email: user.email, name: user.name, role: user.role } } as const
  }

  async refreshAccessToken(accessJwt: JwtSigner, refreshJwt: JwtSigner, refreshToken: string) {
    const payload = await refreshJwt.verify(refreshToken)
    if (!payload || payload.type !== 'refresh' || !payload.sub) {
      return { error: 'Invalid refresh token', status: 401 } as const
    }

    const tokenHash = this.hashToken(refreshToken)
    const row = await this.refreshTokenRepo.findByHash(tokenHash)
    if (!row) return { error: 'Refresh token revoked or expired', status: 401 } as const

    const user = await this.userRepo.findById(payload.sub as string)
    if (!user || !user.isActive) return { error: 'User not found or inactive', status: 401 } as const

    // Rotate: revoke the old token, issue a fresh pair.
    await this.refreshTokenRepo.revoke(tokenHash)
    const pair = await this.generateTokenPair(accessJwt, refreshJwt, {
      id: user.id,
      role: user.role,
    })

    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      ...pair,
    } as const
  }

  async logout(refreshToken: string): Promise<void> {
    await this.refreshTokenRepo.revoke(this.hashToken(refreshToken))
  }
}
