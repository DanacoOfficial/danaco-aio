// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ImapIngestService } from './imap-ingest.service.js'
import type { InboundMail } from '../mail/mail.service.js'

function mail(over: Partial<InboundMail>): InboundMail {
  return {
    uid: 1, messageId: '<m1@x>', inReplyTo: null, references: [], subject: 'T',
    from: [{ name: 'A', address: 'a@b.pl' }], to: [{ name: '', address: 'me@x.pl' }],
    date: '2026-06-30T00:00:00.000Z', text: 'tresc', html: null, ...over,
  }
}

const account: any = { id: 'acc1', tenantId: 't1', userId: 'u1', email: 'me@x.pl' }

describe('ImapIngestService.threadId', () => {
  const svc = new ImapIngestService({} as any, {} as any, {} as any)
  it('References[0] ma priorytet (korzeń wątku)', () => {
    expect(svc.threadId({ references: ['<root@x>', '<mid@x>'], inReplyTo: '<mid@x>', messageId: '<self@x>', uid: 5 }, 'acc1')).toBe('<root@x>')
  })
  it('bez References -> In-Reply-To', () => {
    expect(svc.threadId({ references: [], inReplyTo: '<parent@x>', messageId: '<self@x>', uid: 5 }, 'acc1')).toBe('<parent@x>')
  })
  it('bez References/In-Reply-To -> własny Message-ID', () => {
    expect(svc.threadId({ references: [], inReplyTo: null, messageId: '<self@x>', uid: 5 }, 'acc1')).toBe('<self@x>')
  })
  it('brak nagłówków -> fallback uid', () => {
    expect(svc.threadId({ references: [], inReplyTo: null, messageId: null, uid: 5 }, 'acc1')).toBe('uid:acc1:5')
  })
})

describe('ImapIngestService.pollAccount', () => {
  let prisma: any, mailSvc: any, inbound: any, svc: ImapIngestService
  beforeEach(() => {
    prisma = { unifiedMessage: { findFirst: vi.fn().mockResolvedValue(null) } }
    inbound = {
      upsertConversation: vi.fn(async (_a: any, i: any) => ({ id: 'conv:' + i.externalThreadId })),
      appendIncoming: vi.fn().mockResolvedValue({}),
    }
    mailSvc = { fetchRecentInbox: vi.fn() }
    svc = new ImapIngestService(prisma, mailSvc, inbound)
  })

  it('grupuje wiadomość i jej odpowiedź w JEDEN wątek (po References)', async () => {
    mailSvc.fetchRecentInbox.mockResolvedValue([
      mail({ uid: 2, messageId: '<reply@x>', inReplyTo: '<orig@x>', references: ['<orig@x>'], subject: 'Re: T' }),
      mail({ uid: 1, messageId: '<orig@x>', references: [], subject: 'T' }),
    ])
    const n = await svc.pollAccount(account)
    expect(n).toBe(2)
    // oba trafiają do wątku '<orig@x>'
    const threads = inbound.upsertConversation.mock.calls.map((c: any[]) => c[1].externalThreadId)
    expect(new Set(threads)).toEqual(new Set(['<orig@x>']))
    expect(inbound.appendIncoming).toHaveBeenCalledTimes(2)
  })

  it('dedup: pomija wiadomości już zingestowane (po externalId)', async () => {
    mailSvc.fetchRecentInbox.mockResolvedValue([mail({ uid: 1, messageId: '<dup@x>' })])
    prisma.unifiedMessage.findFirst.mockResolvedValue({ id: 'existing' }) // już jest
    const n = await svc.pollAccount(account)
    expect(n).toBe(0)
    expect(inbound.appendIncoming).not.toHaveBeenCalled()
  })

  it('externalId pochodzi z Message-ID; fallback na uid gdy brak', async () => {
    mailSvc.fetchRecentInbox.mockResolvedValue([mail({ uid: 7, messageId: null, references: [], inReplyTo: null })])
    await svc.pollAccount(account)
    expect(inbound.appendIncoming).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ externalId: 'uid:acc1:7' }),
    )
  })
})
