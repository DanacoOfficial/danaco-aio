// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { RagService } from './rag.service.js'
import type { PrismaService } from '../../core/prisma.service.js'

function makePrisma(rows: unknown[] = []) {
  return { $queryRaw: vi.fn().mockResolvedValue(rows) }
}

describe('RagService.search (Postgres FTS)', () => {
  let prisma: ReturnType<typeof makePrisma>
  let svc: RagService

  beforeEach(() => {
    prisma = makePrisma()
    svc = new RagService(prisma as unknown as PrismaService)
  })

  it('scopuje zapytanie po tenantId — przekazany jako PARAMETR (izolacja multi-tenant)', async () => {
    await svc.search('T1', 'faktura zaległa')
    expect(prisma.$queryRaw).toHaveBeenCalledOnce()
    const params = prisma.$queryRaw.mock.calls[0].slice(1) // [tenantId, query, query, take]
    expect(params).toContain('T1') // tenantId jest parametrem zapytania
  })

  it('przekazuje treść zapytania do FTS (plainto_tsquery)', async () => {
    await svc.search('T1', 'faktura zaległa')
    const params = prisma.$queryRaw.mock.calls[0].slice(1)
    expect(params).toContain('faktura zaległa')
  })

  it('puste/za krótkie zapytanie nie woła bazy i zwraca pustą listę', async () => {
    const res = await svc.search('T1', '  a   ')
    expect(res.items).toEqual([])
    expect(prisma.$queryRaw).not.toHaveBeenCalled()
  })

  it('ogranicza limit do zakresu 1..50 (parametr LIMIT)', async () => {
    await svc.search('T1', 'faktura', 9999)
    const params = prisma.$queryRaw.mock.calls[0].slice(1)
    expect(params).toContain(50) // take sklampowane do 50
  })

  it('mapuje wiersze na skróty z fragmentem treści (snippet) wokół trafienia', async () => {
    const body =
      'Dzień dobry, w załączeniu przesyłam fakturę za usługi. Prosimy o terminową płatność. Pozdrawiamy.'
    prisma = makePrisma([
      {
        id: 'm1',
        conversationId: 'c1',
        channel: 'email',
        subject: 'Płatność',
        bodyText: body,
        fromJson: { name: 'Jan' },
        sentAt: new Date('2026-06-01'),
      },
    ])
    svc = new RagService(prisma as unknown as PrismaService)
    const res = await svc.search('T1', 'fakturę')
    expect(res.items).toHaveLength(1)
    expect(res.items[0].id).toBe('m1')
    expect(res.items[0].snippet).toContain('fakturę')
    expect(res.items[0].from).toEqual({ name: 'Jan' })
  })

  it('snippet jest null gdy brak treści', async () => {
    prisma = makePrisma([
      {
        id: 'm2',
        conversationId: 'c1',
        channel: 'email',
        subject: 'Faktura',
        bodyText: null,
        fromJson: {},
        sentAt: new Date(),
      },
    ])
    svc = new RagService(prisma as unknown as PrismaService)
    const res = await svc.search('T1', 'faktura')
    expect(res.items[0].snippet).toBeNull()
  })
})
