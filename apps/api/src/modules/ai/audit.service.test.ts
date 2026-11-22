// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { AuditService } from './audit.service.js'
import type { PrismaService } from '../../core/prisma.service.js'

/** Mock PrismaService z modelem aiAudit. */
function makePrisma() {
  return {
    aiAudit: {
      create: vi.fn().mockResolvedValue({ id: 'a1' }),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      aggregate: vi.fn().mockResolvedValue({ _sum: { tokensIn: 0, tokensOut: 0 } }),
    },
    $transaction: vi.fn(),
  }
}

describe('AuditService.record', () => {
  let prisma: ReturnType<typeof makePrisma>
  let svc: AuditService

  beforeEach(() => {
    prisma = makePrisma()
    svc = new AuditService(prisma as unknown as PrismaService)
  })

  it('zapisuje zdarzenie scopowane po tenantId + userId', async () => {
    await svc.record('T1', 'U1', { action: 'summarize', model: 'claude-opus-4-8', tokensIn: 10, tokensOut: 5 })
    expect(prisma.aiAudit.create).toHaveBeenCalledOnce()
    const data = prisma.aiAudit.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('T1')
    expect(data.userId).toBe('U1')
    expect(data.action).toBe('summarize')
    expect(data.model).toBe('claude-opus-4-8')
    expect(data.tokensIn).toBe(10)
    expect(data.tokensOut).toBe(5)
  })

  it('normalizuje ujemne/ułamkowe tokeny do nieujemnych liczb całkowitych', async () => {
    await svc.record('T1', 'U1', { action: 'draft', tokensIn: -3, tokensOut: 7.9 })
    const data = prisma.aiAudit.create.mock.calls[0][0].data
    expect(data.tokensIn).toBe(0)
    expect(data.tokensOut).toBe(7)
    expect(data.model).toBeNull()
  })

  it('best-effort: błąd zapisu NIE propaguje (audyt nie wywraca operacji AI)', async () => {
    prisma.aiAudit.create.mockRejectedValueOnce(new Error('db down'))
    await expect(svc.record('T1', 'U1', { action: 'triage' })).resolves.toBeUndefined()
  })
})

describe('AuditService.list', () => {
  let prisma: ReturnType<typeof makePrisma>
  let svc: AuditService

  beforeEach(() => {
    prisma = makePrisma()
    svc = new AuditService(prisma as unknown as PrismaService)
    // $transaction wykonuje przekazaną tablicę operacji i zwraca ich wyniki.
    prisma.$transaction.mockResolvedValue([
      [{ id: 'a1', action: 'summarize', model: 'm', tokensIn: 3, tokensOut: 2, createdAt: new Date() }],
      1,
      { _sum: { tokensIn: 3, tokensOut: 2 } },
    ])
  })

  it('zwraca pozycje, total i sumy tokenów; scopuje where po tenantId', async () => {
    const res = await svc.list('T1', { limit: 10, offset: 0 })
    expect(res.total).toBe(1)
    expect(res.items).toHaveLength(1)
    expect(res.totals).toEqual({ tokensIn: 3, tokensOut: 2 })

    // każde zapytanie w transakcji musi mieć tenantId w where
    const ops = prisma.aiAudit.findMany.mock.calls
    expect(ops[0][0].where.tenantId).toBe('T1')
    expect(prisma.aiAudit.count.mock.calls[0][0].where.tenantId).toBe('T1')
    expect(prisma.aiAudit.aggregate.mock.calls[0][0].where.tenantId).toBe('T1')
  })

  it('ogranicza limit do zakresu 1..200 i dodaje filtr action do where', async () => {
    await svc.list('T1', { limit: 9999, offset: -5, action: 'translate' })
    const where = prisma.aiAudit.findMany.mock.calls[0][0].where
    expect(where.action).toBe('translate')
    expect(prisma.aiAudit.findMany.mock.calls[0][0].take).toBe(200)
    expect(prisma.aiAudit.findMany.mock.calls[0][0].skip).toBe(0)
  })
})
