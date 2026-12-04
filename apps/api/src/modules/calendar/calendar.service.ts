// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { Calendar, CalendarEvent } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import {
  calendarCreateSchema,
  calendarUpdateSchema,
  eventCreateSchema,
  eventRangeQuerySchema,
  eventUpdateSchema,
} from './dto.js'
import { expandRecurrence, type EventInstance } from './recurrence.js'
import { z } from 'zod'

/**
 * CalendarService — logika modułu kalendarza.
 * KRYTYCZNE: każde zapytanie domenowe scopowane po tenantId (izolacja multi-tenant).
 * Kalendarze i wydarzenia należą do (tenantId, userId). Przy pierwszym użyciu
 * tworzony jest domyślny kalendarz (isDefault).
 */
@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Walidacja zod -> spójny 400 (zamiast 500 z surowym ZodError). */
  private parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
    const r = schema.safeParse(input)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  // ---------- kalendarze ----------

  /** Pobiera kalendarz SCOPOWANY po tenantId+userId; 404 gdy obcy/nieistniejący. */
  private async loadCalendar(auth: AuthContext, calendarId: string): Promise<Calendar> {
    const cal = await this.prisma.calendar.findFirst({
      where: { id: calendarId, tenantId: auth.tenantId, userId: auth.userId },
    })
    if (!cal) throw new NotFoundException({ error: 'calendar_not_found' })
    return cal
  }

  /**
   * Zwraca domyślny kalendarz użytkownika, tworząc go przy pierwszym użyciu.
   * Scope: tenantId+userId.
   */
  async ensureDefaultCalendar(auth: AuthContext): Promise<Calendar> {
    const existing = await this.prisma.calendar.findFirst({
      where: { tenantId: auth.tenantId, userId: auth.userId, isDefault: true },
    })
    if (existing) return existing

    // Brak domyślnego — utwórz. Gdyby istniał jakikolwiek kalendarz, oznacz najstarszy.
    const any = await this.prisma.calendar.findFirst({
      where: { tenantId: auth.tenantId, userId: auth.userId },
      orderBy: { createdAt: 'asc' },
    })
    if (any) {
      return this.prisma.calendar.update({ where: { id: any.id }, data: { isDefault: true } })
    }
    return this.prisma.calendar.create({
      data: { tenantId: auth.tenantId, userId: auth.userId, name: 'Kalendarz', isDefault: true },
    })
  }

  async listCalendars(auth: AuthContext) {
    // Zapewnij istnienie domyślnego kalendarza przy pierwszym użyciu.
    await this.ensureDefaultCalendar(auth)
    const calendars = await this.prisma.calendar.findMany({
      where: { tenantId: auth.tenantId, userId: auth.userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
    return { calendars }
  }

  async createCalendar(auth: AuthContext, body: unknown) {
    const data = this.parse(calendarCreateSchema, body)

    // Jeśli tworzymy domyślny — zdejmij flagę z pozostałych (scope tenant+user).
    if (data.isDefault) {
      await this.prisma.calendar.updateMany({
        where: { tenantId: auth.tenantId, userId: auth.userId, isDefault: true },
        data: { isDefault: false },
      })
    }

    const calendar = await this.prisma.calendar.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        name: data.name,
        ...(data.color ? { color: data.color } : {}),
        isDefault: data.isDefault ?? false,
      },
    })
    return { calendar }
  }

  async updateCalendar(auth: AuthContext, calendarId: string, body: unknown) {
    await this.loadCalendar(auth, calendarId)
    const data = this.parse(calendarUpdateSchema, body)

    if (data.isDefault === true) {
      await this.prisma.calendar.updateMany({
        where: { tenantId: auth.tenantId, userId: auth.userId, isDefault: true, NOT: { id: calendarId } },
        data: { isDefault: false },
      })
    }

    const calendar = await this.prisma.calendar.update({
      where: { id: calendarId },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
        ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
      },
    })
    return { calendar }
  }

  async deleteCalendar(auth: AuthContext, calendarId: string) {
    const cal = await this.loadCalendar(auth, calendarId)
    if (cal.isDefault) {
      throw new BadRequestException({ error: 'cannot_delete_default_calendar' })
    }
    // onDelete: Cascade na CalendarEvent usuwa powiązane wydarzenia.
    await this.prisma.calendar.delete({ where: { id: calendarId } })
    return { ok: true }
  }

  // ---------- wydarzenia ----------

  /** Pobiera wydarzenie SCOPOWANE po tenantId+userId; 404 gdy obce/nieistniejące. */
  private async loadEvent(auth: AuthContext, eventId: string): Promise<CalendarEvent> {
    const ev = await this.prisma.calendarEvent.findFirst({
      where: { id: eventId, tenantId: auth.tenantId, userId: auth.userId },
    })
    if (!ev) throw new NotFoundException({ error: 'event_not_found' })
    return ev
  }

  /**
   * Lista wydarzeń w zakresie [from, to]. Scope tenant+user.
   * Dla wydarzeń z prostym rrule (DAILY/WEEKLY) zwraca rozwinięte instancje w zakresie;
   * dla złożonych reguł zwraca pojedyncze wydarzenie + surowy rrule (rozwijanie po stronie klienta).
   */
  async listEvents(auth: AuthContext, query: unknown) {
    const q = this.parse(eventRangeQuerySchema, query)

    // Wybór wydarzeń: nawracające mogą zaczynać się przed zakresem, dlatego nie filtrujemy
    // po startAt dla tych z rrule — pobieramy nienawracające w zakresie ORAZ wszystkie nawracające
    // zaczynające się przed końcem zakresu.
    const where = {
      tenantId: auth.tenantId,
      userId: auth.userId,
      ...(q.calendarId ? { calendarId: q.calendarId } : {}),
      OR: [
        // jednorazowe przecinające zakres
        { rrule: null, startAt: { lte: q.to }, endAt: { gte: q.from } },
        // nawracające zaczynające się przed końcem zakresu
        { rrule: { not: null }, startAt: { lte: q.to } },
      ],
    }

    const rows = await this.prisma.calendarEvent.findMany({
      where,
      orderBy: { startAt: 'asc' },
    })

    const events = rows.flatMap((ev) => this.materializeEvent(ev, q.from, q.to))
    events.sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    return { events, from: q.from.toISOString(), to: q.to.toISOString() }
  }

  /**
   * Zamienia wiersz wydarzenia na 1+ instancji do zwrócenia klientowi.
   * Bez rrule → pojedyncza instancja. Z prostym rrule → rozwinięte instancje w zakresie.
   * Ze złożonym rrule → pojedyncza instancja + surowy rrule.
   */
  private materializeEvent(ev: CalendarEvent, from: Date, to: Date) {
    const base = this.publicEvent(ev)
    if (!ev.rrule) return [base]

    let expanded: EventInstance[] | null = null
    try {
      expanded = expandRecurrence(ev.startAt, ev.endAt, ev.rrule, from, to)
    } catch (e) {
      this.logger.warn(`Nie udało się rozwinąć rrule dla wydarzenia ${ev.id}: ${(e as Error).message}`)
      expanded = null
    }

    if (!expanded) {
      // Złożony rrule — pojedyncze wydarzenie, klient rozwija sam.
      return [{ ...base, recurring: true, expanded: false }]
    }

    return expanded.map((inst, idx) => ({
      ...base,
      // Instancja powtórzenia: stabilny identyfikator pochodny.
      instanceId: `${ev.id}:${inst.startAt.getTime()}`,
      occurrence: idx,
      recurring: true,
      expanded: true,
      startAt: inst.startAt.toISOString(),
      endAt: inst.endAt.toISOString(),
    }))
  }

  /** Publiczny kształt wydarzenia (daty jako ISO). */
  private publicEvent(ev: CalendarEvent) {
    return {
      id: ev.id,
      calendarId: ev.calendarId,
      title: ev.title,
      description: ev.description,
      location: ev.location,
      startAt: ev.startAt.toISOString(),
      endAt: ev.endAt.toISOString(),
      allDay: ev.allDay,
      rrule: ev.rrule,
      color: ev.color,
    }
  }

  async createEvent(auth: AuthContext, body: unknown) {
    const data = this.parse(eventCreateSchema, body)

    // Wybór kalendarza: podany (zwalidowany scope) lub domyślny.
    const calendar = data.calendarId
      ? await this.loadCalendar(auth, data.calendarId)
      : await this.ensureDefaultCalendar(auth)

    const event = await this.prisma.calendarEvent.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        calendarId: calendar.id,
        title: data.title,
        description: data.description ?? null,
        location: data.location ?? null,
        startAt: data.startAt,
        endAt: data.endAt,
        allDay: data.allDay ?? false,
        rrule: data.rrule ?? null,
        color: data.color ?? null,
      },
    })
    return { event: this.publicEvent(event) }
  }

  async updateEvent(auth: AuthContext, eventId: string, body: unknown) {
    const current = await this.loadEvent(auth, eventId)
    const data = this.parse(eventUpdateSchema, body)

    // Walidacja krzyżowa dat, gdy podano tylko jedno pole — porównaj z istniejącym.
    const nextStart = data.startAt ?? current.startAt
    const nextEnd = data.endAt ?? current.endAt
    if (nextStart.getTime() > nextEnd.getTime()) {
      throw new BadRequestException({ error: 'invalid', detail: 'startAt musi być <= endAt' })
    }

    // Zmiana kalendarza — zweryfikuj, że docelowy należy do użytkownika.
    if (data.calendarId && data.calendarId !== current.calendarId) {
      await this.loadCalendar(auth, data.calendarId)
    }

    const event = await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: {
        ...(data.calendarId !== undefined ? { calendarId: data.calendarId } : {}),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.location !== undefined ? { location: data.location } : {}),
        ...(data.startAt !== undefined ? { startAt: data.startAt } : {}),
        ...(data.endAt !== undefined ? { endAt: data.endAt } : {}),
        ...(data.allDay !== undefined ? { allDay: data.allDay } : {}),
        ...(data.rrule !== undefined ? { rrule: data.rrule } : {}),
        ...(data.color !== undefined ? { color: data.color } : {}),
      },
    })
    return { event: this.publicEvent(event) }
  }

  async deleteEvent(auth: AuthContext, eventId: string) {
    await this.loadEvent(auth, eventId)
    await this.prisma.calendarEvent.delete({ where: { id: eventId } })
    return { ok: true }
  }
}
