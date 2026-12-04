// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { NotificationsService } from './notifications.service.js'
import type { AuthContext } from '../tenancy/types.js'

/** Mock PrismaService — tylko wykorzystywane metody modelu Notification. */
function makePrisma() {
  return {
    notification: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      count: vi.fn(),
    },
  }
}

/** Mock SseRegistry — interesuje nas tylko pushToUser. */
function makeSse() {
  return { pushToUser: vi.fn().mockReturnValue(1) }
}

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'member', permissions: [] }
const otherAuth: AuthContext = { tenantId: 't2', userId: 'u2', role: 'member', permissions: [] }

function notifRow(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'n1',
    tenantId: 't1',
    userId: 'u1',
    type: 'info',
    title: 'Tytuł',
    body: null,
    data: {},
    read: false,
    createdAt: new Date('2026-06-01T08:00:00Z'),
    ...over,
  }
}

let prisma: ReturnType<typeof makePrisma>
let sse: ReturnType<typeof makeSse>
let svc: NotificationsService

beforeEach(() => {
  prisma = makePrisma()
  sse = makeSse()
  svc = new NotificationsService(prisma as any, sse as any)
})

describe('create', () => {
  it('zapisuje powiadomienie scopowane po tenantId+userId i pushuje przez SSE', async () => {
    prisma.notification.create.mockImplementation(async ({ data }: any) => notifRow({ ...data }))
    const res = await svc.create('t1', 'u1', { title: 'Nowa wiadomość', type: 'mail', body: 'treść' })

    const data = prisma.notification.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.userId).toBe('u1')
    expect(data.type).toBe('mail')
    expect(data.title).toBe('Nowa wiadomość')
    expect(data.body).toBe('treść')

    // Push do właściwej pary tenant:user, zdarzenie 'notification'.
    expect(sse.pushToUser).toHaveBeenCalledOnce()
    const [tid, uid, ev] = sse.pushToUser.mock.calls[0]
    expect(tid).toBe('t1')
    expect(uid).toBe('u1')
    expect(ev.event).toBe('notification')
    expect(ev.data.title).toBe('Nowa wiadomość')

    // Zwracany kształt publiczny ma createdAt jako ISO string.
    expect(res.createdAt).toBe('2026-06-01T08:00:00.000Z')
  })

  it('domyślny type=info i body=null gdy nie podano', async () => {
    prisma.notification.create.mockImplementation(async ({ data }: any) => notifRow({ ...data }))
    await svc.create('t1', 'u1', { title: 'Krótka' })
    const data = prisma.notification.create.mock.calls[0][0].data
    expect(data.type).toBe('info')
    expect(data.body).toBeNull()
    expect(data.data).toEqual({})
  })

  it('błąd pushu SSE nie wywraca zapisu powiadomienia', async () => {
    prisma.notification.create.mockImplementation(async ({ data }: any) => notifRow({ ...data }))
    sse.pushToUser.mockImplementation(() => {
      throw new Error('transport down')
    })
    await expect(svc.create('t1', 'u1', { title: 'Mimo wszystko' })).resolves.toMatchObject({
      title: 'Mimo wszystko',
    })
  })
})

describe('list', () => {
  it('filtruje po tenantId+userId i zwraca licznik nieprzeczytanych', async () => {
    prisma.notification.findMany.mockResolvedValue([notifRow()])
    prisma.notification.count.mockResolvedValue(3)
    const out = await svc.list(auth, {})
    const where = prisma.notification.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(where.userId).toBe('u1')
    expect(where.read).toBeUndefined()
    expect(out.unreadCount).toBe(3)
    expect(out.notifications[0].id).toBe('n1')
  })

  it('unread=true dokłada filtr read:false', async () => {
    prisma.notification.findMany.mockResolvedValue([])
    prisma.notification.count.mockResolvedValue(0)
    await svc.list(auth, { unread: 'true' })
    const where = prisma.notification.findMany.mock.calls[0][0].where
    expect(where.read).toBe(false)
  })

  it('limit poza zakresem -> 400', async () => {
    await expect(svc.list(auth, { limit: 0 })).rejects.toBeInstanceOf(BadRequestException)
  })

  it('domyślny limit 50', async () => {
    prisma.notification.findMany.mockResolvedValue([])
    prisma.notification.count.mockResolvedValue(0)
    await svc.list(auth, {})
    expect(prisma.notification.findMany.mock.calls[0][0].take).toBe(50)
  })
})

describe('markRead', () => {
  it('oznacza nieprzeczytane jako przeczytane (scope tenant+user)', async () => {
    prisma.notification.findFirst.mockResolvedValue(notifRow({ read: false }))
    prisma.notification.update.mockResolvedValue(notifRow({ read: true }))
    const res = await svc.markRead(auth, 'n1')
    expect(res).toEqual({ ok: true })
    const where = prisma.notification.findFirst.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(where.userId).toBe('u1')
    expect(prisma.notification.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: { read: true } })
  })

  it('obcy tenant -> 404, brak update', async () => {
    prisma.notification.findFirst.mockResolvedValue(null)
    await expect(svc.markRead(otherAuth, 'n1')).rejects.toBeInstanceOf(NotFoundException)
    expect(prisma.notification.update).not.toHaveBeenCalled()
  })

  it('już przeczytane -> ok bez ponownego update', async () => {
    prisma.notification.findFirst.mockResolvedValue(notifRow({ read: true }))
    const res = await svc.markRead(auth, 'n1')
    expect(res).toEqual({ ok: true })
    expect(prisma.notification.update).not.toHaveBeenCalled()
  })
})

describe('markAllRead', () => {
  it('aktualizuje wszystkie nieprzeczytane użytkownika', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 5 })
    const res = await svc.markAllRead(auth)
    expect(res).toEqual({ ok: true, updated: 5 })
    const where = prisma.notification.updateMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(where.userId).toBe('u1')
    expect(where.read).toBe(false)
  })
})
