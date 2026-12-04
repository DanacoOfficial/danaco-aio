// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { ContactsService } from './contacts.service.js'
import type { AuthContext } from '../../tenancy/types.js'

/** Mock PrismaService — tylko wykorzystywane metody modelu contact. */
function makePrisma() {
  return {
    contact: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  }
}

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'member', permissions: [] }
const otherAuth: AuthContext = { tenantId: 't2', userId: 'u2', role: 'member', permissions: [] }

function row(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'c1',
    tenantId: 't1',
    ownerId: 'u1',
    displayName: 'Jan Kowalski',
    firstName: 'Jan',
    lastName: 'Kowalski',
    org: 'Danaco',
    title: null,
    emails: ['jan@danaco.pl'],
    phones: [],
    tags: ['VIP'],
    notes: null,
    createdAt: new Date('2026-06-01T00:00:00Z'),
    updatedAt: new Date('2026-06-01T00:00:00Z'),
    ...over,
  }
}

let prisma: ReturnType<typeof makePrisma>
let svc: ContactsService

beforeEach(() => {
  prisma = makePrisma()
  svc = new ContactsService(prisma as any)
})

describe('scoping multi-tenant', () => {
  it('list filtruje po tenantId', async () => {
    prisma.contact.findMany.mockResolvedValue([])
    await svc.list(auth, {})
    const where = prisma.contact.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
  })

  it('get obcego tenanta -> 404 (findFirst nie znajduje)', async () => {
    prisma.contact.findFirst.mockResolvedValue(null)
    await expect(svc.get(otherAuth, 'c1')).rejects.toBeInstanceOf(NotFoundException)
    const where = prisma.contact.findFirst.mock.calls[0][0].where
    expect(where.tenantId).toBe('t2')
    expect(where.id).toBe('c1')
  })

  it('update obcego tenanta -> 404, brak zapisu', async () => {
    prisma.contact.findFirst.mockResolvedValue(null)
    await expect(svc.update(otherAuth, 'c1', { displayName: 'X' })).rejects.toBeInstanceOf(
      NotFoundException,
    )
    expect(prisma.contact.update).not.toHaveBeenCalled()
  })

  it('remove obcego tenanta -> 404, brak usunięcia', async () => {
    prisma.contact.findFirst.mockResolvedValue(null)
    await expect(svc.remove(otherAuth, 'c1')).rejects.toBeInstanceOf(NotFoundException)
    expect(prisma.contact.delete).not.toHaveBeenCalled()
  })

  it('create zapisuje tenantId + ownerId z auth', async () => {
    prisma.contact.create.mockImplementation(async ({ data }: any) => row(data))
    await svc.create(auth, { displayName: 'Nowy Kontakt', emails: ['n@x.pl'] })
    const data = prisma.contact.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.ownerId).toBe('u1')
    expect(data.displayName).toBe('Nowy Kontakt')
  })
})

describe('walidacja i CRUD', () => {
  it('create bez displayName -> 400', async () => {
    await expect(svc.create(auth, { emails: ['a@b.pl'] })).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.contact.create).not.toHaveBeenCalled()
  })

  it('create z nieprawidłowym e-mailem -> 400', async () => {
    await expect(
      svc.create(auth, { displayName: 'A', emails: ['nie-email'] }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('create deduplikuje tablice', async () => {
    prisma.contact.create.mockImplementation(async ({ data }: any) => row(data))
    await svc.create(auth, {
      displayName: 'Dup',
      emails: ['a@b.pl', 'a@b.pl'],
      tags: ['x', 'x', 'y'],
    })
    const data = prisma.contact.create.mock.calls[0][0].data
    expect(data.emails).toEqual(['a@b.pl'])
    expect(data.tags).toEqual(['x', 'y'])
  })

  it('update aktualizuje tylko podane pola', async () => {
    prisma.contact.findFirst.mockResolvedValue(row())
    prisma.contact.update.mockImplementation(async ({ data }: any) => row({ ...data }))
    await svc.update(auth, 'c1', { org: 'Nowa Firma' })
    const data = prisma.contact.update.mock.calls[0][0].data
    expect(data.org).toBe('Nowa Firma')
    expect(data.displayName).toBeUndefined()
  })
})

describe('wyszukiwanie ?q', () => {
  it('q po displayName/org buduje WHERE OR (DB) i scope tenanta', async () => {
    prisma.contact.findMany.mockResolvedValue([])
    await svc.list(auth, { q: 'danaco' })
    const where = prisma.contact.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(Array.isArray(where.OR)).toBe(true)
  })

  it('q dopasowuje też po e-mailu (filtr w pamięci)', async () => {
    // 1. zapytanie (OR po displayName/org) -> brak; 2. zapytanie (wszystkie) -> jest mail.
    prisma.contact.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([row({ id: 'c9', displayName: 'Zielony', org: null, emails: ['biuro@danaco.pl'] })])
    const res = await svc.list(auth, { q: 'danaco' })
    expect(res.contacts.map((c) => c.id)).toContain('c9')
  })

  it('filtr ?tag dopasowuje bez rozróżniania wielkości liter', async () => {
    prisma.contact.findMany.mockResolvedValue([
      row({ id: 'a', tags: ['VIP'] }),
      row({ id: 'b', tags: ['Inny'] }),
    ])
    const res = await svc.list(auth, { tag: 'vip' })
    expect(res.contacts.map((c) => c.id)).toEqual(['a'])
  })
})

describe('import / eksport vCard', () => {
  it('import zapisuje sparsowane kontakty scoped po tenantId', async () => {
    prisma.contact.create.mockImplementation(async ({ data }: any) => row(data))
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Import Test',
      'EMAIL:i@t.pl',
      'END:VCARD',
    ].join('\r\n')
    const res = await svc.importVcard(auth, { vcard: vcf })
    expect(res.imported).toBe(1)
    const data = prisma.contact.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.ownerId).toBe('u1')
    expect(data.displayName).toBe('Import Test')
    expect(data.emails).toEqual(['i@t.pl'])
  })

  it('import pustego vCard -> 0, brak zapisu', async () => {
    const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'END:VCARD'].join('\r\n')
    const res = await svc.importVcard(auth, { vcard: vcf })
    expect(res.imported).toBe(0)
    expect(prisma.contact.create).not.toHaveBeenCalled()
  })

  it('import bez treści -> 400', async () => {
    await expect(svc.importVcard(auth, { vcard: '' })).rejects.toBeInstanceOf(BadRequestException)
  })

  it('eksport pobiera tylko kontakty tenanta i zwraca vCard', async () => {
    prisma.contact.findMany.mockResolvedValue([row()])
    const out = await svc.exportVcard(auth, {})
    const where = prisma.contact.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(out.filename).toBe('kontakty.vcf')
    expect(out.vcard).toContain('FN:Jan Kowalski')
  })
})
