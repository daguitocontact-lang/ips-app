import { Elysia, t } from 'elysia'
import { bearerPlugin, jwtPlugin, resolveUser, type User } from '../middleware/auth'
import { DocumentService } from '../services/DocumentService'

function denyNonAdmin(user: User, set: { status?: number | string }): boolean {
  if (user.role !== 'admin') {
    set.status = 403
    return true
  }
  return false
}

export class DocumentController {
  constructor(private documentService: DocumentService) {}

  routes() {
    return new Elysia({ prefix: '/documents' })
      .use(bearerPlugin)
      .use(jwtPlugin)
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
            .resolve(async ({ jwt, bearer }) => ({
              currentUser: (await resolveUser(jwt, bearer))!,
            }))
            .get('/', async ({ currentUser, set }) => {
              if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
              return this.documentService.list()
            })
            // Multipart upload — streams straight to S3, never to local disk.
            .post(
              '/',
              async ({ currentUser, body, set }) => {
                if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
                const result = await this.documentService.upload({
                  title: body.title,
                  userId: body.userId,
                  file: body.file,
                })
                set.status = 201
                return result
              },
              {
                body: t.Object({
                  file: t.File({ maxSize: '50m' }),
                  title: t.String({ minLength: 1 }),
                  userId: t.Optional(t.String()),
                }),
              },
            )
            // Short-lived presigned URL for the client to fetch + cache locally.
            .get('/:id/url', async ({ currentUser, params, set }) => {
              if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
              const result = await this.documentService.getDownloadUrl(params.id)
              if ('error' in result) {
                set.status = result.status
                return { error: result.error }
              }
              return result
            })
            .delete('/:id', async ({ currentUser, params, set }) => {
              if (denyNonAdmin(currentUser, set)) return { error: 'Forbidden — admin only' }
              const result = await this.documentService.remove(params.id)
              if ('error' in result) {
                set.status = result.status
                return { error: result.error }
              }
              return result
            }),
      )
  }
}
