import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'

import { UserRepository } from './repositories/UserRepository'
import { DocumentRepository } from './repositories/DocumentRepository'
import { AuthService } from './services/AuthService'
import { UserService } from './services/UserService'
import { StorageService } from './services/StorageService'
import { DocumentService } from './services/DocumentService'
import { AuthController } from './controllers/AuthController'
import { UserController } from './controllers/UserController'
import { DocumentController } from './controllers/DocumentController'

// ─── Wiring (repositories → services → controllers) ──────────────────────────
const userRepo = new UserRepository()
const documentRepo = new DocumentRepository()

const authService = new AuthService(userRepo)
const userService = new UserService(userRepo)
const storageService = new StorageService()
const documentService = new DocumentService(documentRepo, storageService)

const authController = new AuthController(authService)
const userController = new UserController(userService)
const documentController = new DocumentController(documentService)

const port = process.env.PORT || 3000

function resolveCorsOrigins(): string[] | true {
  const raw = process.env.CORS_ORIGINS
  if (raw) return raw.split(',').map((s) => s.trim()).filter(Boolean)
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGINS must be set in production')
  }
  // Dev defaults: Vite (web) + Expo dev server + Tauri desktop (prod webview origin).
  return [
    'http://localhost:5174',
    'http://localhost:8081',
    'tauri://localhost',
    'http://tauri.localhost',
  ]
}

const app = new Elysia()
  .use(cors({ origin: resolveCorsOrigins(), credentials: true }))
  .use(
    swagger({
      documentation: {
        info: { title: 'IPS API', version: '1.0.0', description: 'IPS App API' },
      },
    }),
  )
  .get('/', () => ({ name: 'IPS API', version: '1.0.0', status: 'running' }))
  .get('/healthz', () => ({ status: 'ok', timestamp: new Date().toISOString() }))
  .use(authController.routes())
  .use(userController.routes())
  .use(documentController.routes())
  .listen(port)

console.log(`🚀 IPS API running at http://localhost:${port}`)
console.log(`📖 Swagger docs at http://localhost:${port}/swagger`)

export type App = typeof app
