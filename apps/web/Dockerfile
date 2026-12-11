# syntax=docker/dockerfile:1
# Imagen del frontend (Next.js standalone). Contexto de build: raíz del monorepo.
#   docker build -f apps/web/Dockerfile --build-arg API_INTERNAL_URL=https://<api> -t gymtonic-web .

FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

# ── Etapa 1: dependencias + build ──
FROM base AS builder

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile --filter @gymtonic/web...

COPY apps/web ./apps/web

# Next fija el destino de los rewrites (/api/* → API) al compilar, por eso es un build-arg.
ARG API_INTERNAL_URL
ENV API_INTERNAL_URL=$API_INTERNAL_URL
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @gymtonic/web build

# ── Etapa 2: ejecución ──
FROM node:22-alpine AS runner
WORKDIR /app

# En ejecución, el endpoint de pago simulado (/billing/simulate) también necesita llegar a la API.
ARG API_INTERNAL_URL
ENV API_INTERNAL_URL=$API_INTERNAL_URL
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=5173
ENV HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public

USER node
EXPOSE 5173

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5173/login >/dev/null || exit 1

CMD ["node", "apps/web/server.js"]
