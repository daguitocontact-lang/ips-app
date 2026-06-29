import { Elysia, t } from 'elysia'
import { accessJwtPlugin, refreshJwtPlugin } from '../middleware/auth'
import { AuthService } from '../services/AuthService'

export class AuthController {
  constructor(private authService: AuthService) {}

  routes() {
    return new Elysia({ prefix: '/auth' })
      .use(accessJwtPlugin)
      .use(refreshJwtPlugin)
      .post(
        '/register',
        async ({ body, jwt, refreshJwt, set }) => {
          const result = await this.authService.register(body.email, body.password, body.name)
          if ('error' in result) {
            set.status = result.status
            return { error: result.error }
          }
          const { accessToken, refreshToken } = await this.authService.generateTokenPair(
            jwt,
            refreshJwt,
            { id: result.user.id, role: result.user.role },
          )
          return { user: result.user, accessToken, refreshToken }
        },
        {
          body: t.Object({
            email: t.String({ format: 'email' }),
            password: t.String({ minLength: 8 }),
            name: t.String({ minLength: 1 }),
          }),
        },
      )
      .post(
        '/login',
        async ({ body, jwt, refreshJwt, set }) => {
          const result = await this.authService.login(body.email, body.password)
          if ('error' in result) {
            set.status = result.status
            return { error: result.error }
          }
          const { accessToken, refreshToken } = await this.authService.generateTokenPair(
            jwt,
            refreshJwt,
            { id: result.user.id, role: result.user.role },
          )
          return { user: result.user, accessToken, refreshToken }
        },
        {
          body: t.Object({
            email: t.String({ format: 'email' }),
            password: t.String(),
          }),
        },
      )
      .post(
        '/refresh',
        async ({ body, jwt, refreshJwt, set }) => {
          const result = await this.authService.refreshAccessToken(jwt, refreshJwt, body.refreshToken)
          if ('error' in result) {
            set.status = result.status
            return { error: result.error }
          }
          return {
            user: result.user,
            accessToken: result.accessToken,
            refreshToken: result.refreshToken,
          }
        },
        { body: t.Object({ refreshToken: t.String() }) },
      )
      .post(
        '/logout',
        async ({ body }) => {
          await this.authService.logout(body.refreshToken)
          return { success: true }
        },
        { body: t.Object({ refreshToken: t.String() }) },
      )
  }
}
