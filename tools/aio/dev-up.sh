#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Danaco AiO — start usług deweloperskich (Postgres + Redis + MinIO) przez docker compose.
# NIE uruchamia kontenera api — backend developer odpala lokalnie (pnpm dev:api).
set -euo pipefail

# Katalog repo (skrypt leży w tools/aio/).
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/deploy/aio/docker-compose.yml"
# Na danaco-kvm-gra2 wolumeny produkcji są przypięte nadpisaniem deploy/aio/docker-compose.override.yml;
# bez niego compose odtworzyłby kontenery z inną konfiguracją wolumenów.
OVERRIDE_FILE="${REPO_ROOT}/deploy/aio/docker-compose.override.yml"
COMPOSE_ARGS=(-f "${COMPOSE_FILE}")
[[ -d /srv/projects/danaco-aio/environments/production/databases/postgres && -f "${OVERRIDE_FILE}" ]] && COMPOSE_ARGS+=(-f "${OVERRIDE_FILE}")

cd "${REPO_ROOT}"

# Wybór poprawnego polecenia compose (plugin v2 albo legacy).
if docker compose version >/dev/null 2>&1; then
  COMPOSE="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE="docker-compose"
else
  echo "[dev-up] Brak docker compose. Zainstaluj Docker." >&2
  exit 1
fi

echo "[dev-up] Uruchamiam usługi: postgres, redis, minio ..."
${COMPOSE} "${COMPOSE_ARGS[@]}" up -d postgres redis minio

echo "[dev-up] Czekam na zdrowie usług ..."
# docker compose respektuje healthcheck z definicji usług.
${COMPOSE} "${COMPOSE_ARGS[@]}" up -d --wait postgres redis minio

echo
echo "[dev-up] Usługi gotowe:"
echo "  PostgreSQL  -> 127.0.0.1:5433  (user=aio pass=aio db=danaco_aio)"
echo "  Redis       -> 127.0.0.1:6380"
echo "  MinIO S3    -> 127.0.0.1:9000  (konsola: 127.0.0.1:9001, user=aio)"
echo
echo "[dev-up] Dalej:"
echo "  1) cp apps/api/.env.example apps/api/.env   # ustaw SESSION_SECRET i ENC_KEY (openssl rand -hex 32)"
echo "  2) pnpm --filter @danaco-aio/api exec prisma db push   # schemat do bazy"
echo "  3) node tools/aio/seed.mjs                   # tenant demo + owner"
echo "  4) pnpm dev:api    (oraz w drugim oknie)  pnpm dev:web"
