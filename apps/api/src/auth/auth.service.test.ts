// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AuthService } from './auth.service.js'
import { CryptoService } from '../core/crypto.service.js'
import { AppConfig } from '../core/config.service.js'
import { SessionService } from './session.service.js'
import { slugify } from './dto.js'

/** Realne krypto (scrypt/AES) — bez DB. */
function makeCrypto(): CryptoService {
  const cfg = Object.create(AppConfig.prototype) as AppConfig
  ;(cfg as any).encKey = Buffer.alloc(32, 7)
  return new CryptoService(cfg)
}

/** Lekki fake Response zbierający ustawione cookie. */
function makeRes() {
  return {
    cookies: {} as Record<string, string>,
    cookie(name: string, val: string) {
      this.cookies[name] = val
    },
    clearCookie() {},
  } as any
}

function makeReq(): any {
  return { headers: { 'user-agent': 'vitest' }, cookies: {} }
}

describe('slugify', () => {
  it('tworzy slug ASCII bez diakrytyk i spacji', () => {
    expect(slugify('Kancelaria Łąka & Co.')).toBe('kancelaria-laka-co')
  })
  it('fallback dla pustego wejscia', () => {
    expect(slugify('!!!')).toBe('org')
  })
})

describe('AuthService.register', () => {
  let prisma: any
  let sessions: SessionService
  let crypto: CryptoService
  let svc: AuthService

  beforeEach(() => {
    crypto = makeCrypto()
    prisma = {
      user: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      tenant: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn() },
      session: { create: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn(async (fn: any) =>
        fn({
          tenant: { create: vi.fn().mockResolvedValue({ id: 't1', slug: 'acme' }) },
          user: {
            create: vi.fn(async ({ data }: any) => ({
              id: 'u1',
              ...data,
            })),
          },
        }),
      ),
    }
    sessions = new SessionService(prisma, crypto, { isProd: false } as any)
    svc = new AuthService(prisma, crypto, sessions)
  })

  it('tworzy tenanta + ownera + sesje, zwraca rolę owner', async () => {
    const res = makeRes()
    const out = await svc.register(makeReq(), res, {
      orgName: 'Acme',
      email: 'Owner@Acme.PL',
      password: 'haslo12345',
    })
    expect(out.user.role).toBe('owner')
    expect(out.user.email).toBe('owner@acme.pl') // znormalizowany lowercase
    expect(res.cookies['aio_session']).toBeTruthy() // sesja ustawiona w cookie
    expect(prisma.session.create).toHaveBeenCalledOnce()
  })

  it('odrzuca zajety email (409 -> ConflictException)', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ id: 'existing' })
    await expect(
      svc.register(makeReq(), makeRes(), { orgName: 'Acme', email: 'a@b.pl', password: 'haslo12345' }),
    ).rejects.toMatchObject({ response: { error: 'email_taken' } })
  })

  it('domyka wyscig: P2002 z bazy -> email_taken (R2)', async () => {
    // check przeszedl (null), ale insert trafil w unikalny indeks email
    prisma.user.findUnique.mockResolvedValueOnce(null)
    prisma.$transaction.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }))
    await expect(
      svc.register(makeReq(), makeRes(), { orgName: 'Acme', email: 'a@b.pl', password: 'haslo12345' }),
    ).rejects.toMatchObject({ response: { error: 'email_taken' } })
  })

  it('odrzuca zbyt krotkie haslo (400)', async () => {
    await expect(
      svc.register(makeReq(), makeRes(), { orgName: 'Acme', email: 'a@b.pl', password: 'krotkie' }),
    ).rejects.toMatchObject({ response: { error: 'invalid' } })
  })
})

describe('AuthService.login / pin', () => {
  let prisma: any
  let sessions: SessionService
  let crypto: CryptoService
  let svc: AuthService

  beforeEach(() => {
    crypto = makeCrypto()
    prisma = {
      user: { findUnique: vi.fn(), update: vi.fn().mockResolvedValue({}) },
      session: {
        create: vi.fn().mockResolvedValue({}),
        deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
    }
    sessions = new SessionService(prisma, crypto, { isProd: false } as any)
    svc = new AuthService(prisma, crypto, sessions)
  })

  it('login: poprawne haslo wystawia sesje', async () => {
    const hash = crypto.hashSecret('haslo12345')
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      tenantId: 't1',
      email: 'a@b.pl',
      displayName: 'A',
      role: 'member',
      passwordHash: hash,
    })
    const res = makeRes()
    const out = await svc.login(makeReq(), res, { email: 'a@b.pl', password: 'haslo12345' })
    expect(out.ok).toBe(true)
    expect(res.cookies['aio_session']).toBeTruthy()
  })

  it('login: deterministyczne wyszukanie po email (findUnique, nie findFirst) — R2', async () => {
    const hash = crypto.hashSecret('haslo12345')
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1', tenantId: 't1', email: 'a@b.pl', displayName: 'A', role: 'member', passwordHash: hash,
    })
    await svc.login(makeReq(), makeRes(), { email: 'A@B.pl', password: 'haslo12345' })
    // klucz R2: login pyta o UNIKALNY email (znormalizowany), nie o pierwszy z brzegu
    expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { email: 'a@b.pl' } })
  })

  it('login: zle haslo -> bad_credentials (401)', async () => {
    const hash = crypto.hashSecret('haslo12345')
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', tenantId: 't1', email: 'a@b.pl', passwordHash: hash, displayName: '', role: 'member' })
    await expect(
      svc.login(makeReq(), makeRes(), { email: 'a@b.pl', password: 'zle-haslo' }),
    ).rejects.toMatchObject({ response: { error: 'bad_credentials' } })
  })

  it('login: nieznany email -> bad_credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(null)
    await expect(
      svc.login(makeReq(), makeRes(), { email: 'x@y.pl', password: 'cokolwiek1' }),
    ).rejects.toMatchObject({ response: { error: 'bad_credentials' } })
  })

  it('setPin: zapisuje hash PIN i uniewaznia pozostale sesje (W-2)', async () => {
    const req: any = makeReq()
    req.cookies['aio_session'] = 'bieżąca'
    await svc.setPin(req, { userId: 'u1', tenantId: 't1', role: 'owner', permissions: [] }, { pin: '1234' })
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u1' } }),
    )
    // zostawiamy bieżącą sesję, usuwamy resztę
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'u1', id: { not: 'bieżąca' } },
    })
  })

  it('setPin: odrzuca PIN spoza 4-12 cyfr', async () => {
    await expect(
      svc.setPin(makeReq(), { userId: 'u1', tenantId: 't1', role: 'owner', permissions: [] }, { pin: 'abc' }),
    ).rejects.toMatchObject({ response: { error: 'invalid_pin' } })
  })
})
