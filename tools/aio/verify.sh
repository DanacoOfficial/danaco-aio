#!/usr/bin/env bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Danaco AiO — lokalna bramka jakości (lustro CI: build -> typecheck -> test).
# Ten skrypt jest lokalnym lustrem bramki CI (.github/workflows/ci.yml) i jest
# wywoływany ręcznie oraz przez hook pre-push.
# Testy backendu są izolowane na mockach (nie dotykają realnej bazy/Redisa) — bezpieczne.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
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
