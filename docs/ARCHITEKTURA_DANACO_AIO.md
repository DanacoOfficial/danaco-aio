<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Architektura platformy Danaco AiO

> Dokument architektoniczny docelowej platformy. Opisuje **co budujemy i jak to działa** —
> nie jest przewodnikiem implementacyjnym. Stan: wersja robocza dla fazowania F-A…F-D.

**Marka:** zieleń `#1A4D2E` / `#0C1F14`, złoto `#B5A17C`.
**Charakter:** wielomodulowy SaaS, modularny monolit, multi-tenant z izolacją po `tenantId`
(docelowo Row-Level Security w PostgreSQL).

---

## 1. Decyzje architektoniczne (ADR — skrót)

| # | Decyzja | Uzasadnienie |
| - | ------- | ------------ |
| D-1 | **Modularny monolit** zamiast mikroserwisów | Jeden zespół, szybkie wydania, niski koszt operacyjny; granice modułów wymuszone w kodzie (moduły Nest), gotowe do późniejszego wydzielenia. |
| D-2 | **NestJS (ESM + NodeNext)** | DI, dekoratory, czytelne moduły; ESM zgodny z nowoczesnym ekosystemem; import z rozszerzeniem `.js`. |
| D-3 | **PostgreSQL + Prisma** | Relacyjny model multi-tenant, RLS, transakcje; Prisma jako warstwa typowanego dostępu. |
| D-4 | **Redis + BullMQ** | Kolejki (wysyłka zaplanowana, synchronizacja kont), cache, pub/sub. |
| D-5 | **React + Vite (web)**, **Electron (desktop)** | Wspólna powłoka SPA; desktop dodaje agenta lokalnego (sprzęt, BT, telefon). |
| D-6 | **Multi-tenant: jedna baza, scoping + RLS** | Niższy koszt niż baza-na-tenanta; izolacja egzekwowana dwuwarstwowo (serwis + RLS). |
| D-7 | **AI: Claude (API + MCP)**, **DeepL** | Asystent i akcje AI przez MCP; tłumaczenia DeepL; klucze opcjonalne (funkcje aktywne po konfiguracji). |
| D-8 | **Sesje cookie + WebAuthn** | Bezhasłowe logowanie sprzętowe; sesje serwerowe z rotacją. |

---

## 2. Diagram wysokopoziomowy (ASCII)

```
                          ┌───────────────────────────────────────────────┐
                          │                  KLIENCI                        │
                          │   Web (React/Vite)        Desktop (Electron)    │
                          │        :5174                  + agent lokalny   │
                          └───────┬───────────────────────────┬────────────┘
                                  │ HTTPS (same-origin)        │ IPC + HTTPS
                                  ▼                            ▼
                       ┌──────────────────────────────────────────────────┐
                       │            BRZEG  (Caddy)  reverse_proxy           │
                       │   HSTS · CSP · X-Frame · Permissions-Policy        │
                       └───────────────────────┬──────────────────────────┘
                                               │  127.0.0.1:8091
                                               ▼
   ┌─────────────────────────────────────────────────────────────────────────────┐
   │                         API — NestJS (modularny monolit)                       │
   │                                                                                │
   │  ┌────────── RDZEŃ (core) ──────────┐   ┌──────── TENANCY ────────┐            │
   │  │ AppConfig · PrismaService        │   │ AuthGuard · Permissions  │            │
   │  │ CryptoService · Health · Filters │   │ CurrentAuth · TenantCtx  │            │
   │  └──────────────────────────────────┘   └──────────────────────────┘            │
   │                                                                                │
   │  ┌──────────────── STREFY (modules) ────────────────┐   ┌──── HOST WTYCZEK ──┐ │
   │  │ KOMUNIKACJA: mail · channels                      │   │ manifest ·         │ │
   │  │ NARZĘDZIA:   tools · ai                           │◄──┤ uprawnienia ·      │ │
   │  │ PRACA / ROZRYWKA (kolejne fazy)                   │   │ sandbox API        │ │
   │  └───────────────────────────────────────────────────┘   └────────────────────┘ │
   │                                                                                │
   │  ┌──────── KONEKTORY ────────┐      ┌──────── JOBS (BullMQ) ────────┐          │
   │  │ IMAP/SMTP · Meta · DeepL  │      │ wysyłka zaplanowana · sync     │          │
   │  │ Claude (MCP/API)          │      │ retry/reconnect                │          │
   │  └────────────────────────────┘      └────────────────────────────────┘          │
   └───────┬───────────────────────────┬───────────────────────────┬────────────────┘
           │                           │                           │
           ▼                           ▼                           ▼
   ┌───────────────┐          ┌───────────────┐          ┌───────────────┐
   │  PostgreSQL   │          │     Redis     │          │  MinIO (S3)   │
   │  (Prisma+RLS) │          │ (BullMQ/cache)│          │  załączniki   │
   └───────────────┘          └───────────────┘          └───────────────┘

   Integracje zewnętrzne:  IMAP/SMTP  ·  Meta (Messenger/Instagram)  ·  DeepL  ·  Anthropic (Claude)
```

---

## 3. Multi-tenant i izolacja

- **Model danych:** każdy rekord domenowy zawiera `tenantId`. Każde zapytanie domenowe jest
  **scopowane po `tenantId`** w warstwie serwisów (krytyczne dla izolacji).
- **Dwie warstwy ochrony:**
  1. *Aplikacyjna* — `TenantContext` z `AuthContext` (z guardu); serwisy nigdy nie ufają
     parametrom klienta jako źródłu `tenantId`.
  2. *Bazowa (docelowo)* — **Row-Level Security**: polityki PostgreSQL filtrujące po
     `tenantId` ustawianym per-połączenie/transakcję, jako siatka bezpieczeństwa.
- **Auth:** sesje serwerowe (cookie `aio_session`) + WebAuthn (rejestracja/uwierzytelnianie
  sprzętowe). Role i uprawnienia (`Role`/`Permission`) egzekwowane przez `PermissionsGuard`
  i dekorator `RequirePermissions`.
- **Sekrety kont** (np. hasła IMAP/SMTP) szyfrowane **AES-256-GCM** z **AAD = tenantId**
  (`CryptoService.encryptSecret/decryptSecret`), więc ciphertext jest związany z tenantem.

---

## 4. Strefy funkcjonalne

| Strefa | Zakres | Moduły (stan/plan) |
| ------ | ------ | ------------------ |
| **KOMUNIKACJA** | poczta (IMAP/SMTP), kanały (Meta), ujednolicona skrzynka, wątki, wysyłka zaplanowana | `mail`, `channels` |
| **PRACA** | zadania, dokumenty, kalendarz, współpraca | (faza późniejsza) |
| **ROZRYWKA** | media, treści, integracje konsumenckie | (faza późniejsza) |
| **NARZĘDZIA** | AI (asystent, tłumaczenia), narzędzia pomocnicze | `ai`, `tools` |

Ujednolicony model wiadomości (`Conversation` + `UnifiedMessage`) pozwala traktować pocztę
i kanały Meta jednolicie (kanał rozróżniany polem `channel`), z izolacją po `tenantId`.

---

## 5. Warstwa konektorów

Konektor = adapter do systemu zewnętrznego, ukrywający szczegóły protokołu za interfejsem strefy.

- **IMAP/SMTP** (`imapflow`, `nodemailer`, `mailparser`):
  - Paginacja **po UID** (nie po numerach sekwencyjnych) — odporność na zmiany skrzynki (audyt).
  - **Timeouty**: `socketTimeout` / `greetingTimeout` / `connectionTimeout` + `Promise.race`
    jako twarda bariera (audyt).
  - **1× retry / reconnect** przy błędach przejściowych.
  - **Logger** (Nest) dla błędów; **brak wycieku** surowych komunikatów błędów do klienta
    (filtr wyjątków zwraca komunikaty ogólne).
- **Meta** (Messenger / Instagram): webhooki przychodzące + API wychodzące, mapowane na model
  ujednolicony. Ryzyko ToS — patrz rejestr ryzyk.
- **DeepL**: tłumaczenia treści (aktywne po ustawieniu klucza).
- **Claude (Anthropic)**: API + **MCP** — asystent i akcje AI, narzędzia udostępniane modelowi
  w kontrolowany sposób (klucz opcjonalny).

---

## 6. Host wtyczek

- **Manifest wtyczki** (`manifestJson`) opisuje tożsamość, wymagane **uprawnienia** i punkty
  rozszerzeń. Instalacje per-tenant (`InstalledPlugin`, unikalne `[tenantId, pluginId]`).
- **Model uprawnień**: wtyczka deklaruje zakresy; host przyznaje (`grantedJson`) i egzekwuje przy
  każdym wywołaniu — wtyczka nie ma dostępu poza przyznanym zakresem ani poza swoim tenantem.
- **SDK** (`packages/plugin-sdk`) + przykład (`packages/example-plugin`) — kontrakt autora wtyczki.
- **Stan cyklu życia**: `installed` → (aktywacja/dezaktywacja) → odinstalowanie; izolacja danych
  wtyczki w obrębie tenanta.

---

## 7. Powłoka desktop + agent lokalny

- **Electron** jako powłoka (te same widoki co web) z dodatkowym **agentem lokalnym**.
- **Agent lokalny** pośredniczy w dostępie do **sprzętu** i **telefonu (Bluetooth)** —
  np. powiadomienia, synchronizacja, urządzenia peryferyjne — przez kanał IPC do powłoki
  i HTTPS do API. Operacje sprzętowe wymagają zgody użytkownika (uprawnienia OS).

---

## 8. Warstwa AI

- **Claude (Anthropic)** — asystent operacyjny i akcje AI; integracja przez **MCP** (narzędzia
  udostępniane modelowi) oraz bezpośrednie wywołania API.
- **DeepL** — tłumaczenia treści (np. wiadomości).
- **Zasada bezpieczeństwa:** klucze (`ANTHROPIC_API_KEY`, `DEEPL_API_KEY`) są opcjonalne;
  funkcje AI/tłumacz aktywują się dopiero po skonfigurowaniu. Dane przekazywane do modeli
  podlegają rejestrowi ryzyk (RODO) i zasadom minimalizacji.

---

## 9. Model danych (Prisma — skrót)

| Model | Rola | Kluczowe pola / scoping |
| ----- | ---- | ----------------------- |
| `Tenant` | najemca (organizacja) | `id`, `slug` (unikalny), `plan` |
| `User` | użytkownik tenanta | `tenantId`, `email` (unikalny w tenancie), `role`, `passwordHash`, `pinHash` |
| `Session` | sesja serwerowa | `userId`, `tenantId`, `expiresAt` |
| `WebauthnCredential` / `WebauthnChallenge` | dane WebAuthn | `userId`, `tenantId`, `publicKey`, `counter` |
| `EmailAccount` | konto pocztowe | `tenantId`, `imapHost`, `smtpHost`, `secretEnc` (AES-GCM) |
| `Conversation` | wątek (poczta/kanał) | `tenantId`, `channel`, `lastMessageAt`, `unread` |
| `UnifiedMessage` | wiadomość ujednolicona | `tenantId`, `conversationId`, `direction`, `fromJson/toJson` |
| `ScheduledMessage` | wysyłka zaplanowana | `tenantId`, `accountId`, `sendAt`, `status`, `attempts` |
| `InstalledPlugin` | instalacja wtyczki | `[tenantId, pluginId]` unikalny, `manifestJson`, `grantedJson` |
| `Pref` | preferencje użytkownika | `userId`, `tenantId`, `data` (JSON) |

Wszystkie pola w **camelCase**. Indeksy po `tenantId` (i parach np. `[tenantId, channel]`).

---

## 10. Bezpieczeństwo (synteza audytu)

- **Sekrety ze środowiska / sekret-store** — `SESSION_SECRET`, `ENC_KEY` nigdy na dysk obok bazy
  (lekcja K-1). W produkcji brak sekretu = błąd startu.
- **CSP włączone na brzegu** (Caddy) + nagłówki: HSTS, X-Frame-Options, X-Content-Type-Options,
  Referrer-Policy, Permissions-Policy, COOP/CORP.
- **IMAP/SMTP**: paginacja po UID, timeouty + `Promise.race`, retry/reconnect, logowanie błędów,
  brak wycieku surowych komunikatów do klienta.
- **Twarde przechwycenie awarii procesu** (`unhandledRejection`/`uncaughtException`) z logowaniem.
- **Walidacja wejścia** (`ValidationPipe` + zod) i globalny filtr wyjątków (ogólne komunikaty).

---

## 11. Fazowanie

| Faza | Zakres | Rezultat |
| ---- | ------ | -------- |
| **F-A — Fundament** | rdzeń (config/prisma/crypto/health), tenancy, auth (sesje + WebAuthn), CI, infra dev/staging, host wtyczek (szkielet) | platforma kompiluje się i uruchamia; multi-tenant + logowanie |
| **F-B — Komunikacja** | migracja poczty z `danaco-mail` (IMAP/SMTP, ujednolicona skrzynka, wysyłka zaplanowana), kanały Meta | strefa KOMUNIKACJA produkcyjna |
| **F-C — AI + Narzędzia** | asystent Claude (MCP/API), DeepL, narzędzia | strefa NARZĘDZIA |
| **F-D — Praca/Rozrywka + Desktop** | moduły PRACA/ROZRYWKA, powłoka Electron + agent lokalny (sprzęt/BT) | pełen zakres platformy |

---

## 12. Rejestr ryzyk (RODO / ToS)

| # | Ryzyko | Obszar | Mitygacja |
| - | ------ | ------ | --------- |
| R-1 | Wyciek danych między tenantami | Izolacja | Scoping w serwisach + RLS; testy izolacji; AAD=tenantId dla sekretów |
| R-2 | Naruszenie ToS platform Meta | Konektory | Tylko oficjalne API/webhooki; limity; zgody użytkownika; monitoring zmian ToS |
| R-3 | Przekazywanie danych osobowych do AI | RODO | Minimalizacja danych; klucze opcjonalne; umowy powierzenia; transparentność wobec użytkownika |
| R-4 | Tłumaczenia treści (DeepL) — dane w transmisji | RODO | Szyfrowanie w tranzycie; opt-in; brak retencji po stronie usługi (zgodnie z umową) |
| R-5 | Kompromitacja sekretów (ENC_KEY) | Bezpieczeństwo | Sekret-store; rotacja; brak zapisu na dysk; AES-256-GCM |
| R-6 | Dostęp wtyczek poza zakresem | Host wtyczek | Model uprawnień egzekwowany per-wywołanie; izolacja per-tenant |
| R-7 | Dostęp agenta lokalnego do sprzętu/telefonu | Desktop | Zgody OS; jawne uprawnienia; kanał IPC ograniczony do powłoki |

---

## 13. Powiązane artefakty

- `README.md` — uruchomienie (dev/staging), zmienne środowiskowe, porty.
- `deploy/aio/docker-compose.yml` — usługi (postgres/redis/minio/api).
- `deploy/aio/Caddy-aio.snippet` — opis brzegu, nagłówków bezpieczeństwa.
- `.github/workflows/ci.yml` — CI (build + typecheck + test).
- `tools/aio/` — `dev-up.sh`, `seed.mjs`, `staging-deploy.sh`, `kopia-bazy.sh`, `verify.sh`.
