FROM oven/bun:1 AS base
WORKDIR /app

# Install workspace dependencies (api + shared only)
COPY package.json bun.lock* ./
COPY packages/api/package.json packages/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN bun install

# Copy sources
COPY packages/shared packages/shared
COPY packages/api packages/api

WORKDIR /app/packages/api
EXPOSE 3000

# On boot: apply migrations, seed (idempotent), then start the server.
CMD ["sh", "-c", "bun run src/db/migrate.ts && bun run scripts/seed.ts && bun run src/index.ts"]
