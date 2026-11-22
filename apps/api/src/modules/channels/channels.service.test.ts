// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { ConversationStore } from './conversation.store.js'
import { ChannelsService } from './channels.service.js'
import { EmailConnector } from './connectors/email.connector.js'
import type { MailPort } from './connectors/mail.port.js'
import type { AuthContext } from '../../tenancy/types.js'

const auth: AuthContext = {
  tenantId: 't1',
  userId: 'u1',
  role: 'owner',
  permissions: ['channels.manage', 'mail.read', 'mail.send'],
}
const other: AuthContext = { ...auth, tenantId: 't2', userId: 'u2' }

function convRow(over: Partial<any> = {}) {
  return {
    id: 'c1',
    tenantId: 't1',
    channel: 'email',
    externalThreadId: null,
    subject: 'Temat',
    lastMessageAt: new Date('2026-06-01T10:00:00.000Z'),
    unread: 2,
    createdAt: new Date('2026-06-01T09:00:00.000Z'),
    ...over,
  }
}

function msgRow(over: Partial<any> = {}) {
  return {
    id: 'm1',
    tenantId: 't1',
    conversationId: 'c1',
    channel: 'email',
    direction: 'in',
    fromJson: { name: 'Jan', address: 'jan@firma.pl' },
    toJson: [{ address: 'biuro@danacogroup.com.pl' }],
    subject: 'Temat',
    bodyText: 'Treść',
    bodyHtml: null,
    attachmentsJson: [],
    externalId: 'uid-42',
    status: 'delivered',
    sentAt: new Date('2026-06-01T10:00:00.000Z'),
    ...over,
  }
}

// Mock PrismaService — tylko metody używane przez ConversationStore.
function makePrisma() {
  return {
    conversation: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    unifiedMessage: {
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  } as any
}

function setup(opts: { mailPort?: MailPort } = {}) {
  const prisma = makePrisma()
  const store = new ConversationStore(prisma)
  const connector = new EmailConnector(store, opts.mailPort)
  const service = new ChannelsService(store, connector)
  return { prisma, store, connector, service }
}

describe('ChannelsService — rejestr konektorów', () => {
  it('rejestruje tylko kanał email w tej fazie', () => {
    const { service } = setup()
    expect(service.listChannels()).toEqual(['email'])
  })
})

describe('ConversationStore — scoping multi-tenant', () => {
  let prisma: any
  let store: ConversationStore
  beforeEach(() => {
    ;({ prisma, store } = setup())
  })

  it('listConversations scopuje po tenantId i kanale, z limitem', async () => {
    prisma.conversation.findMany.mockResolvedValue([convRow()])
    const res = await store.listConversations(auth, { channel: 'email', limit: 10, offset: 5 })
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', channel: 'email' }, take: 10, skip: 5 }),
    )
    expect(res[0].id).toBe('c1')
    expect(res[0].unread).toBe(2)
  })

  it('limit jest ograniczany do MAX_LIMIT', async () => {
    prisma.conversation.findMany.mockResolvedValue([])
    await store.listConversations(auth, { limit: 99999 })
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 200 }))
  })

  it('getConversation rzuca 404 dla obcego tenanta (findFirst zwraca null)', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null)
    prisma.unifiedMessage.findMany.mockResolvedValue([])
    await expect(store.getConversation(other, 'c1')).rejects.toBeInstanceOf(NotFoundException)
    expect(prisma.conversation.findFirst).toHaveBeenCalledWith({
      where: { id: 'c1', tenantId: 't2' },
    })
  })

  it('listMessages potwierdza własność konwersacji i scopuje liczenie po tenantId', async () => {
    prisma.conversation.findFirst.mockResolvedValue(convRow())
    prisma.unifiedMessage.findMany.mockResolvedValue([]) // participantsOf
    prisma.$transaction.mockResolvedValue([1, [msgRow()]])
    const res = await store.listMessages(auth, 'c1', { limit: 20 })
    expect(res.total).toBe(1)
    expect(res.messages[0].from.address).toBe('jan@firma.pl')
    expect(res.messages[0].direction).toBe('in')
  })

  it('getMessage scopuje po tenantId + conversationId', async () => {
    prisma.unifiedMessage.findFirst.mockResolvedValue(msgRow())
    const m = await store.getMessage(auth, 'c1', 'm1')
    expect(prisma.unifiedMessage.findFirst).toHaveBeenCalledWith({
      where: { id: 'm1', conversationId: 'c1', tenantId: 't1' },
    })
    expect(m.id).toBe('m1')
  })

  it('appendOutgoing zapisuje kierunek out i podbija lastMessageAt', async () => {
    prisma.conversation.findFirst.mockResolvedValue(convRow())
    prisma.unifiedMessage.findMany.mockResolvedValue([])
    prisma.unifiedMessage.create.mockResolvedValue(msgRow({ id: 'm2', direction: 'out', status: 'sent' }))
    await store.appendOutgoing(auth, {
      conversationId: 'c1',
      channel: 'email',
      from: { address: 'acc1' },
      to: [{ address: 'jan@firma.pl' }],
      subject: 'Re: Temat',
    })
    expect(prisma.unifiedMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tenantId: 't1', direction: 'out' }) }),
    )
    expect(prisma.conversation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', tenantId: 't1' } }),
    )
  })
})

describe('ChannelsService.send — delegacja do konektora email', () => {
  it('wysyła przez MailPort i zapisuje ślad wychodzący', async () => {
    const mailPort: MailPort = {
      send: vi.fn().mockResolvedValue({ messageId: 'mid-1', accepted: ['jan@firma.pl'], rejected: [] }),
    }
    const { service, prisma } = setup({ mailPort })
    prisma.conversation.findFirst.mockResolvedValue(convRow())
    prisma.unifiedMessage.findMany.mockResolvedValue([])
    prisma.unifiedMessage.create.mockResolvedValue(msgRow({ id: 'm3', direction: 'out' }))

    const res = await service.send(auth, 'c1', 'acc1', {
      to: [{ address: 'jan@firma.pl' }],
      bodyText: 'Odpowiedź',
    })
    expect(mailPort.send).toHaveBeenCalledWith(auth, 'acc1', expect.objectContaining({ text: 'Odpowiedź' }))
    expect(res.externalId).toBe('mid-1')
    expect(res.accepted).toEqual(['jan@firma.pl'])
  })

  it('rzuca channel_send_unavailable gdy MailPort nie jest wpięty', async () => {
    const { service, prisma } = setup() // brak mailPort
    prisma.conversation.findFirst.mockResolvedValue(convRow())
    prisma.unifiedMessage.findMany.mockResolvedValue([])
    await expect(
      service.send(auth, 'c1', 'acc1', { to: [{ address: 'jan@firma.pl' }] }),
    ).rejects.toThrow('channel_send_unavailable')
  })

  it('nie wysyła, gdy konwersacja należy do innego tenanta', async () => {
    const mailPort: MailPort = { send: vi.fn() }
    const { service, prisma } = setup({ mailPort })
    prisma.conversation.findFirst.mockResolvedValue(null)
    await expect(
      service.send(other, 'c1', 'acc1', { to: [{ address: 'x@y.pl' }] }),
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(mailPort.send).not.toHaveBeenCalled()
  })
})

describe('ChannelsService.receiveWebhook — szkielet', () => {
  it('przyjmuje whatsapp', async () => {
    const { service } = setup()
    await expect(service.receiveWebhook('whatsapp', { foo: 1 })).resolves.toEqual({
      accepted: true,
      provider: 'whatsapp',
    })
  })

  it('odrzuca nieobsługiwanego dostawcę', async () => {
    const { service } = setup()
    await expect(service.receiveWebhook('telegram', {})).rejects.toBeInstanceOf(BadRequestException)
  })
})
