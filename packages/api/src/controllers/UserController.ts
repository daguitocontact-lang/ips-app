import { Elysia, t } from 'elysia'
import { bearerPlugin, jwtPlugin, resolveUser, type User } from '../middleware/auth'
import { UserService } from '../services/UserService'

/** Returns true (and sets 403) when the user is not an admin. */
function denyNonAdmin(user: User, set: { status?: number | string }): boolean {
  if (user.role !== 'admin') {
    set.status = 403
    return true
  }
  return false
}

export class UserController {
  constructor(private userService: UserService) {}

  routes() {
    return new Elysia({ prefix: '/users' })
      .use(bearerPlugin)
      .use(jwtPlugin)
      // Every /users route requires a valid, active user.
      .guard(
        {
          async beforeHandle({ jwt, bearer, set }) {
            const user = await resolveUser(jwt, bearer)
            if (!user) {
              set.status = 401
              return { error: 'Unauthorized' }
            }
          },
        },
        (app) =>
          app
            .resolve(async ({ jwt, bearer }) => {
              const currentUser = (await resolveUser(jwt, bearer))!
              return { currentUser }
            })
            // Current user's own profile — any authenticated user.
            .get('/me', ({ currentUser }) => {
              const { passwordHash, ...rest } = currentUser
              return { data: rest }
            })
            // ─── Admin-only CRUD over users ───────────────────────────────
            .get(
              '/',
              async ({ currentUser, query, set }) => {
                if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
                const page = query.page ? Number(query.page) : 1
                const pageSize = query.pageSize ? Number(query.pageSize) : 25
                return this.userService.list({ search: query.search, page, pageSize })
              },
              {
                query: t.Object({
                  search: t.Optional(t.String()),
                  page: t.Optional(t.String()),
                  pageSize: t.Optional(t.String()),
                }),
              },
            )
            .get('/:id', async ({ currentUser, params, set }) => {
              if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
              const result = await this.userService.getById(params.id)
              if ('error' in result) {
                set.status = result.status
                return { error: result.error }
              }
              return result
            })
            .post(
              '/',
              async ({ currentUser, body, set }) => {
                if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
                const result = await this.userService.create(body)
                if ('error' in result) {
                  set.status = result.status
                  return { error: result.error }
                }
                set.status = 201
                return result
              },
              {
                body: t.Object({
                  name: t.String({ minLength: 1 }),
                  email: t.String({ format: 'email' }),
                  password: t.String({ minLength: 8 }),
                  phone: t.Optional(t.String()),
                  role: t.Optional(t.Union([t.Literal('user'), t.Literal('admin')])),
                }),
              },
            )
            .put(
              '/:id',
              async ({ currentUser, params, body, set }) => {
                if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
                const result = await this.userService.update(params.id, body)
                if ('error' in result) {
                  set.status = result.status
                  return { error: result.error }
                }
                return result
              },
              {
                body: t.Object({
                  name: t.Optional(t.String({ minLength: 1 })),
                  email: t.Optional(t.String({ format: 'email' })),
                  password: t.Optional(t.String({ minLength: 8 })),
                  phone: t.Optional(t.String()),
                  role: t.Optional(t.Union([t.Literal('user'), t.Literal('admin')])),
                  isActive: t.Optional(t.Boolean()),
                }),
              },
            )
            .delete('/:id', async ({ currentUser, params, set }) => {
              if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
              const result = await this.userService.remove(params.id, currentUser.id)
              if ('error' in result) {
                set.status = result.status
                return { error: result.error }
              }
              return result
            }),
      )
  }
}
