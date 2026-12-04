#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Danaco AiO — REALNY deploy na staging (systemd, NIE docker).
#
# Tor produkcyjny tej instancji (danaco-kvm-gra2): usługa
# systemd `danaco-aio.service` uruchamia `node dist/main.js` z apps/api; środowisko
# (sekrety) w /etc/danaco/secrets/danaco-aio/srodowisko.env. API serwuje też
# SPA z apps/web/dist. Docker compose (deploy/aio/docker-compose.yml) dostarcza WYŁĄCZNIE
# infrastrukturę dev (postgres/redis/minio) — usługa `api` w compose jest pod profilem
# "container" i normalnie się nie podnosi (kolidowałaby na :8091).
#
# Kroki: backup bazy -> build (contracts+api+web) -> prisma migrate deploy ->
#        restart systemd -> health check. Idempotentny; przy błędzie podpowiada rollback.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${REPO_ROOT}"

SERVICE="${SERVICE:-danaco-aio.service}"
ENV_FILE="${ENV_FILE:-/etc/danaco/secrets/danaco-aio/srodowisko.env}"
PG_CONTAINER="${PG_CONTAINER:-danaco-aio-postgres-1}"
PG_DB="${PG_DB:-danaco_aio}"
PG_USER="${PG_USER:-aio}"
BACKUP_DIR="${BACKUP_DIR:-${HOME}/.danaco-aio-backups}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8091/health}"
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_DELAY="${HEALTH_DELAY:-2}"

step() { printf '\n\033[1;36m[deploy] %s\033[0m\n' "$*"; }
die()  { printf '\n\033[1;31m[deploy] BŁĄD: %s\033[0m\n' "$*" >&2; exit 1; }

# 0) Preflight
command -v pnpm >/dev/null 2>&1 || die "brak pnpm na tym serwerze — zbuduj na danaco-nexus (MCP danaco-programy) albo podaj pnpm w PATH."
if [[ -f apps/api/.env ]]; then
  : # Prisma sama wczyta apps/api/.env
elif sudo test -r "${ENV_FILE}"; then
  # Tylko DATABASE_URL dla `prisma migrate deploy`; wartości nie wypisujemy.
  DATABASE_URL="$(sudo grep -m1 '^DATABASE_URL=' "${ENV_FILE}" | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')"
  [[ -n "${DATABASE_URL}" ]] || die "brak DATABASE_URL w ${ENV_FILE}."
  export DATABASE_URL
else
  die "brak środowiska: ani apps/api/.env, ani ${ENV_FILE}."
fi
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')"
step "Wdrażam commit ${GIT_SHA} (gałąź $(git branch --show-current 2>/dev/null || echo '?'))"

# 1) Backup bazy PRZED migracją (sieć bezpieczeństwa — audyt R10: brak backupów)
step "1/5 Backup bazy ${PG_DB} -> ${BACKUP_DIR}"
mkdir -p "${BACKUP_DIR}"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
DUMP="${BACKUP_DIR}/${PG_DB}_${STAMP}_pre_${GIT_SHA}.sql.gz"
if sudo docker exec "${PG_CONTAINER}" pg_dump -U "${PG_USER}" -d "${PG_DB}" 2>/dev/null | gzip > "${DUMP}"; then
  printf '  backup: %s (%s)\n' "${DUMP}" "$(du -h "${DUMP}" | cut -f1)"
else
  die "pg_dump nieudany — przerywam PRZED migracją (brak sieci bezpieczeństwa)."
fi

# 2) Build (contracts -> api + web). Front serwowany przez API z apps/web/dist.
step "2/5 Build (contracts + api + web)"
pnpm --filter @danaco-aio/contracts build
pnpm --filter @danaco-aio/api prisma:generate
pnpm --filter @danaco-aio/api build
pnpm --filter @danaco-aio/web build

# 3) Migracje (deterministyczne; NIE db push).
# DATABASE_URL: z apps/api/.env (Prisma) albo wyeksportowany z ENV_FILE w preflight — NIE sourcujemy .env w shellu
# (zawiera wartości ze spacjami, np. RP_NAME=Danaco AiO, które wywaliłyby `source`).
step "3/5 prisma migrate deploy"
pnpm --filter @danaco-aio/api exec prisma migrate deploy

# 4) Restart usługi systemd
step "4/5 Restart ${SERVICE}"
sudo systemctl restart "${SERVICE}"

# 5) Health check
step "5/5 Health check: ${HEALTH_URL}"
ok=0
for i in $(seq 1 "${HEALTH_RETRIES}"); do
  if body="$(curl -fsS --max-time 5 "${HEALTH_URL}" 2>/dev/null)" && printf '%s' "${body}" | grep -q '"ok":true'; then
    printf '  health OK (próba %s): %s\n' "${i}" "${body}"; ok=1; break
  fi
  printf '  czekam... (%s/%s)\n' "${i}" "${HEALTH_RETRIES}"; sleep "${HEALTH_DELAY}"
done

if [[ "${ok}" -ne 1 ]]; then
  printf '\n\033[1;31m[deploy] Health check NIEUDANY. Ostatnie logi:\033[0m\n' >&2
  sudo journalctl -u "${SERVICE}" -n 60 --no-pager >&2 || true
  cat >&2 <<ROLLBACK

ROLLBACK (ręczny):
  1) kod:  git checkout <poprzedni_sha> && pnpm -r build && sudo systemctl restart ${SERVICE}
  2) baza: gunzip -c ${DUMP} | sudo docker exec -i ${PG_CONTAINER} psql -U ${PG_USER} -d ${PG_DB}
ROLLBACK
  die "deploy nieudany (health check)."
fi

step "✓ Deploy ${GIT_SHA} zakończony. Backup: ${DUMP}"
