// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { CalendarService } from './calendar.service.js'
import type { AuthContext } from '../../tenancy/types.js'

/** Mock PrismaService — tylko wykorzystywane metody. */
function makePrisma() {
  return {
    calendar: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    calendarEvent: {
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

let prisma: ReturnType<typeof makePrisma>
let svc: CalendarService

beforeEach(() => {
  prisma = makePrisma()
  svc = new CalendarService(prisma as any)
})

describe('scoping multi-tenant', () => {
  it('listEvents filtruje po tenantId+userId', async () => {
    prisma.calendarEvent.findMany.mockResolvedValue([])
    await svc.listEvents(auth, { from: '2026-06-01T00:00:00Z', to: '2026-06-30T00:00:00Z' })
    const where = prisma.calendarEvent.findMany.mock.calls[0][0].where
    expect(where.tenantId).toBe('t1')
    expect(where.userId).toBe('u1')
  })

  it('updateEvent obcego tenanta -> 404 (findFirst nie znajduje)', async () => {
    prisma.calendarEvent.findFirst.mockResolvedValue(null)
    await expect(svc.updateEvent(otherAuth, 'ev1', { title: 'X' })).rejects.toBeInstanceOf(NotFoundException)
    const where = prisma.calendarEvent.findFirst.mock.calls[0][0].where
    expect(where.tenantId).toBe('t2')
    expect(where.userId).toBe('u2')
  })

  it('deleteCalendar obcego tenanta -> 404', async () => {
    prisma.calendar.findFirst.mockResolvedValue(null)
    await expect(svc.deleteCalendar(auth, 'cal-x')).rejects.toBeInstanceOf(NotFoundException)
  })
})

describe('walidacja dat', () => {
  it('createEvent z startAt > endAt -> 400', async () => {
    await expect(
      svc.createEvent(auth, {
        title: 'Spotkanie',
        startAt: '2026-06-02T10:00:00Z',
        endAt: '2026-06-02T09:00:00Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.calendarEvent.create).not.toHaveBeenCalled()
  })

  it('listEvents z from > to -> 400', async () => {
    await expect(
      svc.listEvents(auth, { from: '2026-06-30T00:00:00Z', to: '2026-06-01T00:00:00Z' }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('updateEvent łączy istniejące daty i wykrywa startAt > endAt', async () => {
    prisma.calendarEvent.findFirst.mockResolvedValue({
      id: 'ev1',
      tenantId: 't1',
      userId: 'u1',
      calendarId: 'cal1',
      startAt: new Date('2026-06-02T08:00:00Z'),
      endAt: new Date('2026-06-02T09:00:00Z'),
    })
    // Nowy startAt po istniejącym endAt.
    await expect(
      svc.updateEvent(auth, 'ev1', { startAt: '2026-06-02T10:00:00Z' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.calendarEvent.update).not.toHaveBeenCalled()
  })

  it('createEvent poprawny -> zapis scopowany po tenantId+userId', async () => {
    prisma.calendar.findFirst.mockResolvedValue({ id: 'cal1', tenantId: 't1', userId: 'u1', isDefault: true })
    prisma.calendarEvent.create.mockImplementation(async ({ data }: any) => ({
      id: 'ev-new',
      ...data,
      startAt: data.startAt,
      endAt: data.endAt,
    }))
    const res = await svc.createEvent(auth, {
      calendarId: 'cal1',
      title: 'Spotkanie',
      startAt: '2026-06-02T09:00:00Z',
      endAt: '2026-06-02T10:00:00Z',
    })
    const data = prisma.calendarEvent.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.userId).toBe('u1')
    expect(res.event.title).toBe('Spotkanie')
  })
})

describe('domyślny kalendarz', () => {
  it('ensureDefaultCalendar tworzy nowy gdy brak jakiegokolwiek', async () => {
    prisma.calendar.findFirst.mockResolvedValueOnce(null) // brak domyślnego
    prisma.calendar.findFirst.mockResolvedValueOnce(null) // brak jakiegokolwiek
    prisma.calendar.create.mockResolvedValue({ id: 'cal-def', tenantId: 't1', userId: 'u1', isDefault: true })
    const cal = await svc.ensureDefaultCalendar(auth)
    expect(cal.isDefault).toBe(true)
    const data = prisma.calendar.create.mock.calls[0][0].data
    expect(data.tenantId).toBe('t1')
    expect(data.userId).toBe('u1')
    expect(data.isDefault).toBe(true)
  })

  it('deleteCalendar domyślnego -> 400', async () => {
    prisma.calendar.findFirst.mockResolvedValue({ id: 'cal1', tenantId: 't1', userId: 'u1', isDefault: true })
    await expect(svc.deleteCalendar(auth, 'cal1')).rejects.toBeInstanceOf(BadRequestException)
    expect(prisma.calendar.delete).not.toHaveBeenCalled()
  })
})

describe('rozwijanie powtórzeń w listEvents', () => {
  it('rozwija proste DAILY do instancji w zakresie', async () => {
    prisma.calendarEvent.findMany.mockResolvedValue([
      {
        id: 'ev1',
        tenantId: 't1',
        userId: 'u1',
        calendarId: 'cal1',
        title: 'Codzienne',
        description: null,
        location: null,
        startAt: new Date('2026-06-01T09:00:00Z'),
        endAt: new Date('2026-06-01T10:00:00Z'),
        allDay: false,
        rrule: 'FREQ=DAILY;COUNT=10',
        color: null,
      },
    ])
    const res = await svc.listEvents(auth, { from: '2026-06-01T00:00:00Z', to: '2026-06-03T23:59:59Z' })
    expect(res.events.length).toBe(3)
    expect((res.events[0] as any).expanded).toBe(true)
    expect((res.events[0] as any).instanceId).toContain('ev1:')
  })

  it('złożony rrule -> pojedyncze wydarzenie, expanded=false', async () => {
    prisma.calendarEvent.findMany.mockResolvedValue([
      {
        id: 'ev2',
        tenantId: 't1',
        userId: 'u1',
        calendarId: 'cal1',
        title: 'Miesięczne',
        description: null,
        location: null,
        startAt: new Date('2026-06-01T09:00:00Z'),
        endAt: new Date('2026-06-01T10:00:00Z'),
        allDay: false,
        rrule: 'FREQ=MONTHLY',
        color: null,
      },
    ])
    const res = await svc.listEvents(auth, { from: '2026-06-01T00:00:00Z', to: '2026-12-31T00:00:00Z' })
    expect(res.events.length).toBe(1)
    expect((res.events[0] as any).expanded).toBe(false)
    expect((res.events[0] as any).rrule).toBe('FREQ=MONTHLY')
  })
})
