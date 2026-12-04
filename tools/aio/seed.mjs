#!/usr/bin/env node
// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
// Danaco AiO — seed bazy: tenant demo + użytkownik owner.
// Uruchom z katalogu apps/api (gdzie wygenerowany jest klient Prisma):
//   node ../../tools/aio/seed.mjs
// albo z roota:  pnpm --filter @danaco-aio/api exec node ../../tools/aio/seed.mjs
//
// Hasło właściciela hashowane scrypt w formacie zgodnym z CryptoService.verifySecret:
//   scrypt$N$r$p$saltHex$hashHex   (N=16384, r=8, p=1, długość 64 B)
// Sekrety NIE są commitowane — wartości można nadpisać przez zmienne środowiskowe.

import crypto from 'node:crypto'
import { createRequire } from 'node:module'

// Klient Prisma jest zależnością apps/api — ładujemy go z kontekstu tego pakietu.
const require = createRequire(import.meta.url)

function loadPrismaClient() {
  // Próbujemy kilku ścieżek, by skrypt działał z roota i z apps/api.
  const candidates = [
    '@prisma/client',
    '../apps/api/node_modules/@prisma/client/index.js',
    '../../node_modules/@prisma/client/index.js',
  ]
  for (const c of candidates) {
    try {
      return require(c)
    } catch {
      /* próbuj dalej */
    }
  }
  throw new Error(
    '[seed] Nie znaleziono @prisma/client. Uruchom najpierw `pnpm --filter @danaco-aio/api prisma:generate`.',
  )
}

/** scrypt -> string zgodny z CryptoService.hashSecret/verifySecret. */
function hashSecret(secret) {
  const salt = crypto.randomBytes(16)
  const N = 16384
  const r = 8
  const p = 1
  const hash = crypto.scryptSync(secret, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 })
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`
}

async function main() {
  const { PrismaClient } = loadPrismaClient()
  const prisma = new PrismaClient()

  const tenantSlug = process.env.SEED_TENANT_SLUG || 'demo'
  const tenantName = process.env.SEED_TENANT_NAME || 'Danaco Demo'
  const ownerEmail = process.env.SEED_OWNER_EMAIL || 'owner@demo.danaco.local'
  const ownerName = process.env.SEED_OWNER_NAME || 'Właściciel Demo'
  const ownerPassword = process.env.SEED_OWNER_PASSWORD || 'Danaco-Demo-2026!'

  try {
    // 1) Tenant demo (idempotentnie po slug).
    const tenant = await prisma.tenant.upsert({
      where: { slug: tenantSlug },
      update: { name: tenantName },
      create: { name: tenantName, slug: tenantSlug, plan: 'trial' },
    })
    console.log(`[seed] Tenant: ${tenant.name} (slug=${tenant.slug}, id=${tenant.id})`)

    // 2) Użytkownik owner w obrębie tenanta (scoping po tenantId — izolacja multi-tenant).
    const passwordHash = hashSecret(ownerPassword)
    const owner = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: ownerEmail } },
      update: { displayName: ownerName, role: 'owner', passwordHash },
      create: {
        tenantId: tenant.id,
        email: ownerEmail,
        displayName: ownerName,
        role: 'owner',
        passwordHash,
      },
    })
    console.log(`[seed] Owner: ${owner.email} (id=${owner.id}, role=${owner.role})`)

    // 3) Domyślne preferencje właściciela.
    await prisma.pref.upsert({
      where: { userId: owner.id },
      update: {},
      create: { userId: owner.id, tenantId: tenant.id, data: {} },
    })

    console.log('[seed] Gotowe.')
    if (!process.env.SEED_OWNER_PASSWORD) {
      console.log(`[seed] Hasło właściciela (domyślne, ZMIEŃ w produkcji): ${ownerPassword}`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error('[seed] Błąd:', e)
  process.exit(1)
})
