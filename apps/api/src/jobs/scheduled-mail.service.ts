// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { z } from 'zod'
import { PrismaService } from '../core/prisma.service.js'
import { QueueService } from './queue.service.js'
import { sendSchema } from '../modules/mail/dto.js'
import type { AuthContext } from '../tenancy/types.js'

/** Wejście planowania: konto + termin (przyszłość) + treść w kształcie sendSchema. */
const scheduleSchema = z.object({
  accountId: z.string().min(1),
  sendAt: z.string().datetime(),
  message: sendSchema,
})

/**
 * ScheduledMailService — planowanie/anulowanie wysyłki zaplanowanej (strona enqueue).
 *
 * KRYTYCZNE: każda operacja scopowana po auth.tenantId (+ userId — wiadomość należy do
 * użytkownika). Treści maila nie trzymamy w jobie — tylko id rekordu; payload (sendSchema)
 * ląduje w ScheduledMessage.payload i jest pobierany atomowo przy wysyłce (worker).
 *
 * Acykliczność: serwis zależy tylko od Prisma + QueueService (NIE od MailModule),
 * więc strona enqueue nie tworzy cyklu Jobs<->Mail. Wysyłkę robi worker przez MAIL_SENDER_PORT.
 */
@Injectable()
export class ScheduledMailService {
  private readonly logger = new Logger(ScheduledMailService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  private publicShape(m: {
    id: string
    accountId: string
    sendAt: Date
    status: string
    attempts: number
    createdAt: Date
  }) {
    return {
      id: m.id,
      accountId: m.accountId,
      sendAt: m.sendAt.toISOString(),
      status: m.status,
      attempts: m.attempts,
      createdAt: m.createdAt.toISOString(),
    }
  }

  /** Planuje wysyłkę: waliduje termin + własność konta, tworzy rekord i kolejkuje (delay). */
  async schedule(auth: AuthContext, body: unknown) {
    const p = scheduleSchema.safeParse(body)
    if (!p.success) throw new BadRequestException({ error: 'invalid', detail: p.error.flatten() })

    const sendAt = new Date(p.data.sendAt)
    if (sendAt.getTime() <= Date.now()) {
      throw new BadRequestException({ error: 'send_at_must_be_future' })
    }

    // Konto musi należeć do tenanta (izolacja) — inaczej 404 zamiast planowania na obce konto.
    const account = await this.prisma.emailAccount.findFirst({
      where: { id: p.data.accountId, tenantId: auth.tenantId },
      select: { id: true },
    })
    if (!account) throw new NotFoundException({ error: 'account_not_found' })

    const rec = await this.prisma.scheduledMessage.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        accountId: p.data.accountId,
        payload: p.data.message as unknown as object,
        sendAt,
        status: 'pending',
      },
    })

    const queued = await this.queue.enqueueScheduledSend(rec.id, auth.tenantId, sendAt)
    if (!queued) {
      // Redis niedostępny — rekord zostaje 'pending'; worker zakolejkuje przy starcie (recovery).
      this.logger.warn(`Zaplanowano ${rec.id}, ale kolejka niedostępna — wyśle przy odzyskaniu.`)
    }
    return this.publicShape(rec)
  }

  /** Lista zaplanowanych wiadomości użytkownika (scope: tenantId + userId). */
  async list(auth: AuthContext) {
    const items = await this.prisma.scheduledMessage.findMany({
      where: { tenantId: auth.tenantId, userId: auth.userId },
      orderBy: { sendAt: 'asc' },
    })
    return { scheduled: items.map((m) => this.publicShape(m)) }
  }

  /** Anuluje zaplanowaną wysyłkę (tylko 'pending'): usuwa job + oznacza 'canceled'. */
  async cancel(auth: AuthContext, id: string) {
    const rec = await this.prisma.scheduledMessage.findFirst({
      where: { id, tenantId: auth.tenantId, userId: auth.userId },
      select: { id: true, status: true },
    })
    if (!rec) throw new NotFoundException({ error: 'scheduled_not_found' })
    if (rec.status !== 'pending') {
      throw new BadRequestException({ error: 'only_pending_cancelable' })
    }

    await this.queue.cancelScheduledSend(id)
    // Atomowo: anuluj tylko jeśli wciąż 'pending' (worker mógł właśnie zaclaimować).
    const res = await this.prisma.scheduledMessage.updateMany({
      where: { id, tenantId: auth.tenantId, status: 'pending' },
      data: { status: 'canceled' },
    })
    if (res.count === 0) throw new BadRequestException({ error: 'only_pending_cancelable' })
    return { ok: true as const }
  }
}
