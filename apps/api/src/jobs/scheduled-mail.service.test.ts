// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ScheduledMailService } from './scheduled-mail.service.js'
import { MailServiceSenderAdapter } from './mail-sender.adapter.js'
import type { AuthContext } from '../tenancy/types.js'

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'owner', permissions: [] }
const future = () => new Date(Date.now() + 3600_000).toISOString()
const msg = { to: ['a@b.pl'], subject: 'Temat', text: 'tresc' }

describe('ScheduledMailService.schedule', () => {
  let prisma: any, queue: any, svc: ScheduledMailService
  beforeEach(() => {
    prisma = {
      emailAccount: { findFirst: vi.fn().mockResolvedValue({ id: 'acc1' }) },
      scheduledMessage: {
        create: vi.fn(async ({ data }: any) => ({ id: 's1', attempts: 0, createdAt: new Date(), ...data })),
      },
    }
    queue = { enqueueScheduledSend: vi.fn().mockResolvedValue(true), cancelScheduledSend: vi.fn() }
    svc = new ScheduledMailService(prisma, queue)
  })

  it('planuje: tworzy rekord (scope tenant+user) i kolejkuje z terminem', async () => {
    const out = await svc.schedule(auth, { accountId: 'acc1', sendAt: future(), message: msg })
    expect(out.status).toBe('pending')
    expect(prisma.scheduledMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: 't1', userId: 'u1', accountId: 'acc1' }) }),
    )
    expect(queue.enqueueScheduledSend).toHaveBeenCalledWith('s1', 't1', expect.any(Date))
  })

  it('odrzuca termin w przeszłości (400)', async () => {
    await expect(
      svc.schedule(auth, { accountId: 'acc1', sendAt: new Date(Date.now() - 1000).toISOString(), message: msg }),
    ).rejects.toMatchObject({ response: { error: 'send_at_must_be_future' } })
  })

  it('odrzuca obce/nieistniejące konto (404)', async () => {
    prisma.emailAccount.findFirst.mockResolvedValueOnce(null)
    await expect(
      svc.schedule(auth, { accountId: 'obce', sendAt: future(), message: msg }),
    ).rejects.toMatchObject({ response: { error: 'account_not_found' } })
  })

  it('odrzuca niepoprawną treść (400)', async () => {
    await expect(
      svc.schedule(auth, { accountId: 'acc1', sendAt: future(), message: { to: [] } }),
    ).rejects.toMatchObject({ response: { error: 'invalid' } })
  })
})

describe('ScheduledMailService.cancel', () => {
  let prisma: any, queue: any, svc: ScheduledMailService
  beforeEach(() => {
    prisma = {
      scheduledMessage: {
        findFirst: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    }
    queue = { cancelScheduledSend: vi.fn().mockResolvedValue(undefined) }
    svc = new ScheduledMailService(prisma, queue)
  })

  it('anuluje pending: usuwa job + oznacza canceled', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue({ id: 's1', status: 'pending' })
    const out = await svc.cancel(auth, 's1')
    expect(out.ok).toBe(true)
    expect(queue.cancelScheduledSend).toHaveBeenCalledWith('s1')
    expect(prisma.scheduledMessage.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 's1', tenantId: 't1', status: 'pending' }) }),
    )
  })

  it('404 gdy brak/obcy rekord', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue(null)
    await expect(svc.cancel(auth, 'x')).rejects.toMatchObject({ response: { error: 'scheduled_not_found' } })
  })

  it('400 gdy już wysłana/niepending', async () => {
    prisma.scheduledMessage.findFirst.mockResolvedValue({ id: 's1', status: 'sent' })
    await expect(svc.cancel(auth, 's1')).rejects.toMatchObject({ response: { error: 'only_pending_cancelable' } })
  })
})

describe('MailServiceSenderAdapter', () => {
  it('sendScheduled odtwarza AuthContext i woła MailService.send z payloadem', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: '<x>' })
    const adapter = new MailServiceSenderAdapter({ send } as any)
    await adapter.sendScheduled({ tenantId: 't1', userId: 'u1', accountId: 'acc1', payload: msg })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: 't1', userId: 'u1' }),
      'acc1',
      msg,
    )
  })
})
