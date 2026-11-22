<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# RLS — aktywacja egzekwowania izolacji tenantów (P0.3 / R1)

## Stan obecny (po migracji `*_rls_tenant_policies`)

- Na 15 tabelach domenowych włączono **Row Level Security** + politykę `tenant_isolation`:
  `USING ("tenantId" = current_setting('app.tenant_id', true))` (+ `WITH CHECK`).
- Polityki są **DORMANT**: użyto `ENABLE` (nie `FORCE`), a aplikacja łączy się rolą
  `aio` będącą **właścicielem** tabel → właściciel **omija RLS**. Dlatego wdrożenie polityk
  **nie zmienia** działania aplikacji (potwierdzone). Migracje (`prisma migrate deploy`) również
  biegną jako `aio` → omijają RLS → działają bez zmian.
- **Aktywne** zabezpieczenie izolacji do czasu aktywacji: zdyscyplinowana warstwa aplikacji
  (każda mutacja poprzedzona scopowanym `load*` po `tenantId`) — patrz audyt 2026-06-28.

## Dowód, że polityki działają (test izolacji cross-tenant, baza-scratch)

Jako rola `aio_app` (NOSUPERUSER, NOBYPASSRLS, nie-owner):
- bez `app.tenant_id` → `SELECT` zwraca **0 wierszy** (deny-by-default);
- `SET LOCAL app.tenant_id='tA'` → widać **tylko** dane tenanta A; `='tB'` → tylko B;
- `SELECT`/`UPDATE` obcego rekordu po `id` → **0 wierszy** (niewidoczny);
- `INSERT` z cudzym `tenantId` → **`ERROR: new row violates row-level security policy`**;
- właściciel `aio` → widzi wszystko (potrzebne migracjom).

## Aktywacja (osobny, dokładnie testowany krok — ryzyko lockoutu!)

> Egzekwowanie włącza się przez przełączenie aplikacji na rolę **non-owner** `aio_app`
> ORAZ ustawianie `app.tenant_id` per żądanie. Bez (2) aplikacja jako `aio_app` zobaczy
> **zero** wierszy domenowych (deny-by-default) i przestanie działać. Dlatego (1) i (2)
> muszą wejść **razem**, po przetestowaniu na bazie-scratch z realnym bootem aplikacji.

### 1. Rola aplikacyjna (sekret z sekret-store, NIE z repo / NIE w migracji)
```sql
CREATE ROLE aio_app LOGIN PASSWORD '<silny_sekret>' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO aio_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aio_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO aio_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO aio_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT ON SEQUENCES TO aio_app;
```
`aio` (owner) zostaje rolą migracji/deployu (omija RLS). `aio_app` = runtime (egzekwowany).

### 2. Wiring aplikacji (carry tenantId per żądanie -> GUC na połączeniu zapytania)

a) **AsyncLocalStorage** (`src/core/tenant-als.ts`): store `{ tenantId?: string }`.
   Middleware globalny: `als.run({}, () => next())` (świeży store per żądanie).
   `AuthGuard` po zbudowaniu `req.auth`: `als.getStore().tenantId = user.tenantId`.

b) **Rozszerzenie Prisma** (GUC na tym samym połączeniu co zapytanie — transakcja):
```ts
client.$extends({ query: { $allModels: { async $allOperations({ args, query }) {
  const tid = als.getStore()?.tenantId
  if (!tid) return query(args)                 // pre-auth / brak tenanta -> tabele bez RLS
  const [, res] = await client.$transaction([
    client.$executeRaw`SELECT set_config('app.tenant_id', ${tid}, true)`,
    query(args),
  ])
  return res
} } } })
```
   - Pre-auth (login/rejestracja/webhook) → brak tenanta → pass-through (tabele auth bez RLS).
   - **WARUNEK**: żadna uwierzytelniona ścieżka nie może używać `$transaction` (kolizja: tx w tx).
     Dlatego najpierw zamienić 2 wsadowe odczyty na `Promise.all`:
     - `src/modules/ai/audit.service.ts` (`$transaction([items,total,agg])`)
     - `src/modules/channels/conversation.store.ts` (`$transaction([total,rows])`)
     `register` (`auth.service.ts`) używa `$transaction`, ale jest publiczny (brak tenanta) → OK.

c) **Integracja z PrismaService**: zastosować `$extends` i udostępnić rozszerzonego klienta
   serwisom (np. provider zwracający extended client, albo proxy w PrismaService). To jedyna
   inwazyjna część — wymaga przejścia warstwy dostępu na rozszerzonego klienta.

### 3. Przełączenie połączenia
`apps/api/.env`: `DATABASE_URL=postgresql://aio_app:<sekret>@127.0.0.1:5433/danaco_aio?schema=public`
(migracje nadal jako `aio` — osobny `MIGRATE_DATABASE_URL` lub ręczny deploy jako owner).

### 4. Test PRZED produkcją (baza-scratch + realny boot aplikacji jako aio_app)
- zaloguj 2 tenantów, zweryfikuj że każdy widzi tylko swoje dane przez API;
- potwierdź, że żaden endpoint nie zwraca pustych list z powodu nieustawionego GUC.

### 5. Rollback (natychmiastowy)
Przywróć `DATABASE_URL` na `aio` i `systemctl restart` — owner omija RLS, apka wraca do stanu
sprzed aktywacji. Polityki zostają (dormant). Zero utraty danych.
