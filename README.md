<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png">
  <img src=".github/assets/banner.png" alt="Danaco AiO" width="100%">
</picture>
</p>

> **About.** Danaco AiO: Danaco operating platform — communication, work, entertainment and tools in one shell (multi-tenant SaaS, NestJS, React, Electron). Part of [Danaco Official](https://github.com/DanacoOfficial), owned by Danaco Holding Group sp. z o.o. The documentation below is written in Polish.

# Danaco AiO

Platforma operacyjna Danaco — **komunikacja + praca + rozrywka + narzędzia** w jednej powłoce.
Architektura: **modularny monolit**, **multi-tenant SaaS** (izolacja po `tenantId`, docelowo Row-Level Security).

Marka: zieleń `#1A4D2E` / `#0C1F14`, złoto `#B5A17C`.

---

## Stos technologiczny

| Warstwa        | Technologia                                              |
| -------------- | ------------------------------------------------------- |
| Backend (API)  | NestJS 10 (ESM + NodeNext), TypeScript 5.7              |
| Baza danych    | PostgreSQL 16 + Prisma 6                                |
| Kolejki/cache  | Redis 7 + BullMQ                                        |
| Pliki/obiekty  | MinIO (S3-compatible) — dev/staging                     |
| Front (web)    | React 18 + Vite 6, TanStack Query, Zustand, React Router|
| Desktop        | Electron (powłoka + agent lokalny) — `apps/desktop`     |
| Auth           | Sesje (cookie `aio_session`) + WebAuthn (@simplewebauthn)|
| AI             | Claude (Anthropic) — API + MCP; DeepL (tłumaczenia)    |
| Monorepo       | pnpm workspaces (Node ≥ 22, pnpm 9.15.9)               |

---

## Architektura katalogów

```
danaco-aio/
├─ apps/
│  ├─ api/                 # backend NestJS (modularny monolit)
│  │  ├─ src/
│  │  │  ├─ core/          # config, prisma, crypto, health, exceptions (rdzeń)
│  │  │  ├─ tenancy/       # AuthGuard, dekoratory uprawnień, kontekst tenanta
│  │  │  ├─ auth/          # logowanie, sesje, WebAuthn
│  │  │  ├─ jobs/          # kolejki BullMQ, workery (np. wysyłka zaplanowana)
│  │  │  ├─ plugins/       # host wtyczek (instalacja, manifest, uprawnienia)
│  │  │  └─ modules/       # strefy domenowe: mail, channels, ai, tools
│  │  └─ prisma/schema.prisma
│  ├─ web/                 # powłoka front (React + Vite), proxy /api -> :8091
│  └─ desktop/             # powłoka Electron + agent lokalny (sprzęt, BT, telefon)
├─ packages/
│  ├─ contracts/           # wspólne typy/kontrakty API (współdzielone web<->api)
│  ├─ plugin-sdk/          # SDK dla autorów wtyczek
│  └─ example-plugin/      # przykładowa wtyczka
├─ deploy/
│  └─ aio/                 # docker-compose.yml (postgres + redis + minio + api), docker-compose.override.yml, fragment Caddy
├─ tools/aio/
│  ├─ dev-up.sh            # start usług dev (postgres+redis+minio)
│  ├─ seed.mjs             # seed bazy (tenant demo + owner)
│  ├─ staging-deploy.sh    # REALNY deploy: backup -> build -> migrate deploy -> restart systemd
│  └─ verify.sh            # lokalna bramka jakości (build + typecheck + testy)
├─ docs/
│  └─ ARCHITEKTURA_DANACO_AIO.md   # pełny dokument architektoniczny
└─ .github/workflows/ci.yml        # CI: build + typecheck + test
```

Strefy domenowe (warstwa `modules/`): **KOMUNIKACJA** (mail, channels), **PRACA**, **ROZRYWKA**,
**NARZĘDZIA** (tools, ai). Każda strefa to moduł Nest; rdzeń (`core/`, `tenancy/`) jest współdzielony.

---

## Uruchomienie — środowisko deweloperskie

Wymagania: Node ≥ 22, pnpm 9.15.9, Docker (compose v2).

```bash
# 1) Zależności
pnpm install

# 2) Usługi (Postgres :5433, Redis :6380, MinIO :9000/:9001)
./tools/aio/dev-up.sh

# 3) Konfiguracja backendu
cp apps/api/.env.example apps/api/.env
#   ustaw SESSION_SECRET i ENC_KEY:  openssl rand -hex 32   (każdy osobno)

# 4) Schemat bazy + dane startowe
pnpm --filter @danaco-aio/api prisma:generate
pnpm --filter @danaco-aio/api exec prisma db push
node tools/aio/seed.mjs           # tenant "demo" + owner

# 5) Start (dwa okna)
pnpm dev:api                     # NestJS na :8091
pnpm dev:web                     # Vite na :5174 (proxy /api -> :8091)
```

Po starcie: front `http://localhost:5174`, health API `http://localhost:8091/health`.

### Build i testy lokalnie

```bash
pnpm -r build        # contracts -> api + web
pnpm -r typecheck    # tsc --noEmit we wszystkich pakietach
pnpm -r test         # vitest (api wymaga działającego Postgres + Redis)
```

---

## Uruchomienie — staging

Realny tor tej instancji to **usługa systemd**, nie kontener. API (`node dist/main.js`
z `apps/api`) serwuje jednocześnie REST (`/api/*`, `/health`) **i** SPA z `apps/web/dist`.
Docker compose dostarcza wyłącznie **infrastrukturę dev** (postgres/redis/minio); serwis
`api` w compose jest pod profilem `container` i normalnie się nie podnosi.

```bash
# Sekrety w /etc/danaco/danaco-aio/srodowisko.env (spis: /etc/danaco/key-indeks.md)
./tools/aio/staging-deploy.sh      # backup bazy -> build -> migrate deploy -> restart systemd -> health
```

Skrypt: robi `pg_dump` (sieć bezpieczeństwa), buduje contracts+api+web, uruchamia
`prisma migrate deploy` (deterministycznie, NIE `db push`), restartuje
`danaco-aio.service` i odpytuje `http://127.0.0.1:8091/health` aż do `"ok":true`.
Przy nieudanym health checku drukuje logi i instrukcję rollbacku (kod + odtworzenie bazy z dumpa).

Usługa systemd: `/etc/systemd/system/danaco-aio.service` (+ `danaco-aio.service.d/`)
(`WorkingDirectory=/srv/projects/danaco-aio/environments/production/current/apps/api`,
`EnvironmentFile=/etc/danaco/danaco-aio/srodowisko.env`). Kontenery postgres/redis/minio:
`deploy/aio/docker-compose.yml` + `deploy/aio/docker-compose.override.yml` (wolumeny w `environments/production/data/`).
Tor kontenerowy (opcjonalny): `docker compose --profile container up -d`.

Kopia bazy: `danaco-aio-kopia.timer` (codziennie 02:30 UTC) uruchamia `tools/aio/kopia-bazy.sh` — `pg_dump -Fc` do
`environments/production/data/kopie/danaco_aio-<dzień tygodnia>.dump` (rotacja 7 dni, nadpisywanie, kopia na tym samym dysku).

Brzeg (Caddy): `/etc/caddy/witryny/danaco-system.caddy` — `admin.` i `login.danaco-group.pl`
(reverse_proxy na `127.0.0.1:8091`), `aio.danaco-group.pl` przekierowuje na `admin.`.
`deploy/aio/Caddy-aio.snippet` opisuje stan wdrożony.

---

## Zmienne środowiskowe (produkcja: `/etc/danaco/danaco-aio/srodowisko.env`, lokalnie: `apps/api/.env`)

| Zmienna           | Opis                                                              | Wymagana |
| ----------------- | ---------------------------------------------------------------- | -------- |
| `NODE_ENV`        | `development` / `production` / `test`                            | tak      |
| `PORT`            | port API (domyślnie `8091`)                                      | nie      |
| `LISTEN_HOST`     | adres nasłuchu API (produkcja: `127.0.0.1`, drop-in 30-nasluch.conf; brak = wszystkie) | nie |
| `APP_VERSION`     | wersja zwracana przez `/health`                                  | nie      |
| `APP_ORIGIN`      | origin frontu (CORS/WebAuthn), np. `http://localhost:5174`       | tak      |
| `APP_HOSTS`       | dozwolone hosty (lista po przecinku) dla WebAuthn RP             | tak      |
| `DATABASE_URL`    | connection string PostgreSQL                                     | tak      |
| `REDIS_URL`       | connection string Redis (BullMQ, cache)                          | tak      |
| `RP_ID`           | WebAuthn Relying Party ID (domena)                              | tak      |
| `RP_NAME`         | nazwa RP prezentowana użytkownikowi                             | nie      |
| `SESSION_SECRET`  | sekret sesji — `openssl rand -hex 32`                            | **tak**  |
| `ENC_KEY`         | klucz AES-256-GCM (64 hex) do szyfrowania sekretów kont         | **tak**  |
| `ANTHROPIC_API_KEY` | klucz Claude (funkcje AI aktywne po ustawieniu)               | nie      |
| `DEEPL_API_KEY`   | klucz DeepL (tłumaczenia)                                        | nie      |

> Bezpieczeństwo (lekcja z audytu K-1): `SESSION_SECRET` i `ENC_KEY` **muszą** pochodzić ze środowiska
> / sekret-store. W produkcji `config.service` rzuca błędem, jeśli ich brak lub mają wartość `CHANGEME…`.
> Nie zapisuj sekretów na dysk obok bazy.

### Porty (dev)

| Usługa     | Host           |
| ---------- | -------------- |
| API        | `:8091`        |
| Web (Vite) | `:5174`        |
| PostgreSQL | `:5433`        |
| Redis      | `:6380`        |
| MinIO S3   | `:9000`        |
| MinIO konsola | `:9001`     |

---

## CI

`.github/workflows/ci.yml` (push/PR na `main`/`develop`): `pnpm install` → `prisma generate` →
`prisma db push` (Postgres usługowy) → build (contracts + api + web) → `typecheck` → `test` (vitest),
z usługami `postgres:16` i `redis:7`. Sekrety w CI są testowe (nie produkcyjne).

---

## Dokumentacja

Pełny dokument architektoniczny docelowej platformy: [`docs/ARCHITEKTURA_DANACO_AIO.md`](docs/ARCHITEKTURA_DANACO_AIO.md).
