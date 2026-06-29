# IPS App — Monorepo

Startup scaffold (login + CRUD de usuarios) basado en la arquitectura de `jorgedarek-app`.

## Stack

- **Runtime / package manager:** [Bun](https://bun.sh) workspaces
- **API** (`packages/api`): [Elysia](https://elysiajs.com) + [Drizzle ORM](https://orm.drizzle.team) + PostgreSQL, JWT (access + refresh), patrón repository / service / controller
- **Web** (`packages/web`): React 19 + Vite + react-router + Zustand
- **Mobile** (`packages/mobile`): Expo + expo-router
- **Desktop** (`packages/desktop`): [Tauri v2](https://tauri.app) — envuelve el panel web en una app nativa liviana
- **Shared** (`packages/shared`): tipos + cliente HTTP con auto-refresh de tokens

## Puesta en marcha — todo con Docker (recomendado)

Levanta **db + api + web** en un solo comando. El contenedor de la API aplica
migraciones y siembra el usuario admin automáticamente al arrancar.

```bash
docker compose up -d --build
```

| Servicio | URL                                            |
| -------- | ---------------------------------------------- |
| Web      | http://localhost:8080                          |
| API      | http://localhost:3000 (Swagger en `/swagger`)  |
| Postgres | localhost:5440                                 |

```bash
docker compose logs -f api     # ver logs
docker compose down            # detener (conserva los datos)
docker compose down -v         # detener y borrar la base
```

> Secretos: para producción pasá `JWT_SECRET`, `JWT_REFRESH_SECRET` y
> `CORS_ORIGINS` (vía `.env` en la raíz o variables de entorno). El compose usa
> valores de desarrollo por defecto.

### Mobile (Expo — fuera de Docker)

La app Expo corre sobre dispositivo/simulador, no en contenedor:

```bash
bun install
EXPO_PUBLIC_API_URL=http://localhost:3000 bun run dev:mobile
```

### Desktop (Tauri v2 — fuera de Docker)

App de escritorio nativa que reutiliza el panel web. **Requisitos:** Rust
(`rustup`) y, en macOS, las Command Line Tools de Xcode.

```bash
# Una sola vez: instalar Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

bun install
bun run dev:desktop      # levanta Vite + compila Rust + abre la ventana
bun run build:desktop    # genera el instalable (.dmg / .app, etc.) en src-tauri/target
```

> La app apunta a la API en `http://localhost:3000` (corré la API local o en
> Docker). El CORS de la API ya incluye el origin de Tauri.
> Para regenerar los iconos: `cd packages/desktop && node make-icon.js && bunx tauri icon ./app-icon.png`.

## Desarrollo local sin Docker (solo la base en contenedor)

```bash
bun install
cp .env.example .env
docker compose up -d db        # solo Postgres
bun run db:generate && bun run db:migrate && bun run db:seed
bun run dev:api                # http://localhost:3000
bun run dev:web                # http://localhost:5174
```

## Credenciales de ejemplo

- **Admin:** `admin@ips.app` / `admin1234`

## Estructura

```
packages/
  api/      Elysia + Drizzle + Postgres
  web/      React + Vite (panel admin: login + CRUD de usuarios)
  mobile/   Expo (login + listado de usuarios)
  shared/   tipos + api-client
```
