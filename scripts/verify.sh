#!/usr/bin/env bash
# Danaco AiO — lokalna bramka jakości (lustro CI: build -> typecheck -> test).
# Repo nie ma remote'a, więc GitHub Actions nie egzekwuje bramki — ten skrypt jest
# kanonicznym "required check" lokalnie. Wywoływany ręcznie oraz przez hook pre-push.
# Testy backendu są izolowane na mockach (nie dotykają realnej bazy/Redisa) — bezpieczne.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

step() { printf '\n\033[1;32m▶ %s\033[0m\n' "$*"; }

step "1/4 Prisma generate"
pnpm --filter @danaco-aio/api prisma:generate

step "2/4 Build (contracts -> api + web)"
pnpm -r build

step "3/4 Typecheck (wszystkie pakiety)"
pnpm -r typecheck

step "4/4 Testy (vitest)"
pnpm -r test

printf '\n\033[1;32m✓ Bramka jakości ZIELONA — build + typecheck + pełny zestaw testów.\033[0m\n'
