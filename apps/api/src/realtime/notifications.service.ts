// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { Notification } from '@prisma/client'
import { z } from 'zod'
import { PrismaService } from '../core/prisma.service.js'
import type { AuthContext } from '../tenancy/types.js'
import { SseRegistry } from './sse.registry.js'

/**
 * NotificationsService — trwałe powiadomienia per użytkownik + push w czasie rzeczywistym.
 *
 * create() zapisuje rekord Notification i NATYCHMIAST wypycha go przez SseRegistry
 * do wszystkich otwartych połączeń SSE danego użytkownika (zdarzenie "notification").
 *
 * Eksportowany z RealtimeModule — inne moduły wstrzykują go i wołają create(...),
 * by powiadomić użytkownika (np. nowa wiadomość, koniec długiego zadania AI).
 *
 * KRYTYCZNE (multi-tenant): każde zapytanie scopowane po tenantId; push również
 * idzie wyłącznie do pary tenantId:userId.
 */

/** Parametry tworzonego powiadomienia. */
export interface CreateNotificationInput {
  type?: string
  title: string
  body?: string | null
  /** Dowolny ładunek pomocniczy (np. odsyłacz, identyfikatory) — domyślnie {}. */
  data?: Record<string, unknown>
}

const listQuerySchema = z.object({
  /** Tylko nieprzeczytane, gdy 'true'. */
  unread: z.coerce.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly sse: SseRegistry,
  ) {}

  /** Walidacja zod -> spójny 400. */
  private parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
    const r = schema.safeParse(input)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  /** Publiczny kształt powiadomienia (createdAt jako ISO). */
  private toPublic(n: Notification) {
    return {
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      data: n.data,
      read: n.read,
      createdAt: n.createdAt.toISOString(),
    }
  }

  /**
   * Tworzy powiadomienie dla wskazanego użytkownika w danym tenancie i wypycha je przez SSE.
   * Sygnatura przyjmuje wprost tenantId/userId, by inne moduły mogły powiadamiać dowolnego
   * użytkownika w obrębie SWOJEGO tenanta (wywołujący odpowiada za poprawny scope).
   */
  async create(tenantId: string, userId: string, input: CreateNotificationInput) {
    const notif = await this.prisma.notification.create({
      data: {
        tenantId,
        userId,
        type: input.type ?? 'info',
        title: input.title,
        body: input.body ?? null,
        data: (input.data ?? {}) as object,
      },
    })

    const pub = this.toPublic(notif)
    try {
      this.sse.pushToUser(tenantId, userId, { event: 'notification', data: pub })
    } catch (e) {
      // Push best-effort — błąd transportu nie może wywrócić zapisu powiadomienia.
      this.logger.warn(`Push SSE powiadomienia nie powiódł się: ${(e as Error).message}`)
    }
    return pub
  }

  /** Lista powiadomień bieżącego użytkownika (scope tenantId+userId), najnowsze pierwsze. */
  async list(auth: AuthContext, query: unknown) {
    const q = this.parse(listQuerySchema, query)
    const items = await this.prisma.notification.findMany({
      where: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        ...(q.unread ? { read: false } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit ?? 50,
    })
    const unreadCount = await this.prisma.notification.count({
      where: { tenantId: auth.tenantId, userId: auth.userId, read: false },
    })
    return { notifications: items.map((n) => this.toPublic(n)), unreadCount }
  }

  /** Oznacza pojedyncze powiadomienie jako przeczytane (scope tenantId+userId). */
  async markRead(auth: AuthContext, id: string) {
    const notif = await this.prisma.notification.findFirst({
      where: { id, tenantId: auth.tenantId, userId: auth.userId },
    })
    if (!notif) throw new NotFoundException({ error: 'notification_not_found' })
    if (notif.read) return { ok: true }
    await this.prisma.notification.update({ where: { id }, data: { read: true } })
    return { ok: true }
  }

  /** Oznacza wszystkie nieprzeczytane powiadomienia użytkownika jako przeczytane. */
  async markAllRead(auth: AuthContext) {
    const res = await this.prisma.notification.updateMany({
      where: { tenantId: auth.tenantId, userId: auth.userId, read: false },
      data: { read: true },
    })
    return { ok: true, updated: res.count }
  }
}
