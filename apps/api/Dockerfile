# Danaco AiO API — multi-stage build (pnpm workspace)
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo

# --- deps ---
FROM base AS deps
COPY pnpm-workspace.yaml package.json ./
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile=false

# --- build ---
FROM deps AS build
COPY . .
RUN pnpm --filter @danaco-aio/contracts build \
 && pnpm --filter @danaco-aio/api prisma:generate \
 && pnpm --filter @danaco-aio/api build

# --- runtime ---
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 8091
# migracje uruchamiane przy starcie, potem serwer
CMD ["sh", "-c", "pnpm prisma migrate deploy && node dist/main.js"]
