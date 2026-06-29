# ─── Build stage ─────────────────────────────────────────────────────────────
FROM oven/bun:1 AS build
WORKDIR /app

# Install workspace dependencies (web + shared only)
COPY package.json bun.lock* ./
COPY packages/web/package.json packages/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN bun install

# Copy sources
COPY packages/shared packages/shared
COPY packages/web packages/web

# API URL is inlined into the bundle by vite.config.ts at build time.
ARG EXPO_PUBLIC_API_URL=http://localhost:3000
ENV EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL

WORKDIR /app/packages/web
RUN bun run build

# ─── Serve stage ─────────────────────────────────────────────────────────────
FROM nginx:alpine AS serve
COPY packages/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/packages/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
