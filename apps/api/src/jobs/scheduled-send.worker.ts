// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  Inject,
  Injectable,
  Logger,
  Optional,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common'
import { Worker, UnrecoverableError, type Job } from 'bullmq'
import { PrismaService } from '../core/prisma.service.js'
import { QueueService } from './queue.service.js'
import {
  SCHEDULED_SEND_QUEUE,
  MAIL_SENDER_PORT,
  type MailSenderPort,
  type ScheduledSendJobData,
} from './types.js'

/** Maks. liczba prób wysyłki pojedynczej wiadomości (twardy limit niezależny od BullMQ). */
const MAX_ATTEMPTS = 3

/**
 * Worker kolejki 'scheduled-send'. Realizuje wysyłkę zaplanowanych wiadomości
 * z naprawami z audytu (dawny scheduler.ts miał wiszący stan 'sending'):
 *
 *  1. ATOMOWY CLAIM — przejście pending -> sending wykonujemy warunkowym UPDATE
 *     (updateMany WHERE status='pending'). Jeśli zaktualizowano 0 wierszy, znaczy
 *     że inny worker/proces już zajął rekord (albo został anulowany) — kończymy bez
 *     wysyłki. Eliminuje wyścig SELECT+UPDATE z poprzedniej wersji.
 *
 *  2. RESET PRZY STARCIE — wiszące 'sending' (po crashu procesu) wracają do 'pending'
 *     i są ponownie kolejkowane. Brak rekordów uwięzionych na zawsze w 'sending'.
 *
 *  3. RETRY Z LIMITEM + BACKOFF — przy błędzie inkrementujemy attempts; po przekroczeniu
 *     MAX_ATTEMPTS oznaczamy 'error' i NIE ponawiamy (UnrecoverableError). Backoff
 *     wykładniczy konfiguruje QueueService (defaultJobOptions).
 *
 *  4. IZOLACJA — KAŻDE zapytanie domenowe scopowane po tenantId.
 *
 *  5. BEZPIECZEŃSTWO BŁĘDÓW — pełny błąd trafia do logów (Logger), do klienta/statusu
 *     nie wyciekają surowe komunikaty.
 *
 * Wysyłkę realizuje lekki port MAIL_SENDER_PORT (wstrzykiwany przez orkiestrator),
 * aby uniknąć cyklu Jobs <-> Mail.
 */
@Injectable()
export class ScheduledSendWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledSendWorker.name)
  private worker?: Worker<ScheduledSendJobData>

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    @Optional() @Inject(MAIL_SENDER_PORT) private readonly mailSender?: MailSenderPort,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const connection = this.queue.getConnection()
    if (!this.queue.isAvailable() || !connection) {
      this.logger.warn(
        'Worker scheduled-send nieaktywny — Redis niedostępny (graceful). Zaplanowana wysyłka wstrzymana.',
      )
      return
    }

    if (!this.mailSender) {
      // Port nie został wpięty (patrz needsWiring). Worker i tak startuje i obsłuży
      // reconnect, ale wysyłka zwróci błąd konfiguracyjny — sygnalizujemy to wyraźnie.
      this.logger.warn(
        'Brak implementacji MAIL_SENDER_PORT — wysyłka zaplanowana zwróci błąd do czasu wpięcia przez orkiestrator.',
      )
    }

    // Odzyskanie po crashu: wiszące 'sending' -> 'pending' + ponowne zakolejkowanie.
    await this.recoverStuckSending()

    this.worker = new Worker<ScheduledSendJobData>(
      SCHEDULED_SEND_QUEUE,
      (job) => this.process(job),
      {
        connection,
        concurrency: 4,
      },
    )

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        `Job wysyłki ${job?.id} nieudany (próba ${job?.attemptsMade}): ${err?.message}`,
      )
    })
    this.worker.on('error', (err) => {
      this.logger.warn(`Worker scheduled-send — błąd: ${err.message}`)
    })

    this.logger.log(`Worker '${SCHEDULED_SEND_QUEUE}' uruchomiony (concurrency=4)`)
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.worker?.close()
    } catch (e) {
      this.logger.warn(`Zamknięcie workera: ${(e as Error).message}`)
    }
  }

  /**
   * Reset wiszących rekordów 'sending' (np. po crashu procesu w trakcie wysyłki).
   * Cofamy do 'pending' i ponownie kolejkujemy z natychmiastowym terminem.
   */
  private async recoverStuckSending(): Promise<void> {
    let stuck: { id: string; tenantId: string }[] = []
    try {
      stuck = await this.prisma.scheduledMessage.findMany({
        where: { status: 'sending' },
        select: { id: true, tenantId: true },
      })
      if (stuck.length === 0) return

      await this.prisma.scheduledMessage.updateMany({
        where: { status: 'sending' },
        data: { status: 'pending' },
      })
      this.logger.warn(`Odzyskano ${stuck.length} wiszących wiadomości 'sending' -> 'pending'`)
    } catch (e) {
      this.logger.error(`Błąd odzyskiwania wiszących 'sending': ${(e as Error).message}`)
      return
    }

    for (const m of stuck) {
      await this.queue.enqueueScheduledSend(m.id, m.tenantId, new Date())
    }
  }

  /**
   * Przetwarza pojedynczy job wysyłki.
   * Rzucony błąd => BullMQ ponowi job wg backoffu, do wyczerpania attempts.
   * UnrecoverableError => brak dalszych prób.
   */
  private async process(job: Job<ScheduledSendJobData>): Promise<void> {
    const { scheduledMessageId, tenantId } = job.data

    // --- ATOMOWY CLAIM: pending -> sending (scopowany po tenantId) ---
    const claim = await this.prisma.scheduledMessage.updateMany({
      where: { id: scheduledMessageId, tenantId, status: 'pending' },
      data: { status: 'sending' },
    })
    if (claim.count === 0) {
      // Już zajęty/wysłany/anulowany przez inny proces — nic nie robimy (idempotencja).
      this.logger.log(
        `Pominięto ${scheduledMessageId} — brak rekordu w stanie 'pending' (zajęty/anulowany).`,
      )
      return
    }

    // Pobranie danych do wysyłki (po claimie; nadal scopowane po tenantId).
    const msg = await this.prisma.scheduledMessage.findFirst({
      where: { id: scheduledMessageId, tenantId },
    })
    if (!msg) {
      this.logger.warn(`Rekord ${scheduledMessageId} zniknął po claimie — pomijam.`)
      return
    }

    if (!this.mailSender) {
      // Brak portu wysyłki — cofamy claim do 'pending' i ponawiamy (to błąd konfiguracji,
      // nie błąd wiadomości). Nie spalamy próby na trwałe.
      await this.prisma.scheduledMessage.updateMany({
        where: { id: scheduledMessageId, tenantId, status: 'sending' },
        data: { status: 'pending' },
      })
      throw new Error('MAIL_SENDER_PORT niewpięty — nie można wysłać')
    }

    try {
      await this.mailSender.sendScheduled({
        tenantId: msg.tenantId,
        userId: msg.userId,
        accountId: msg.accountId,
        payload: msg.payload,
      })

      await this.prisma.scheduledMessage.updateMany({
        where: { id: scheduledMessageId, tenantId, status: 'sending' },
        data: { status: 'sent', attempts: { increment: 1 } },
      })
      this.logger.log(`Wysłano zaplanowaną wiadomość ${scheduledMessageId} (tenant=${tenantId})`)
    } catch (e) {
      // Inkrementacja prób i decyzja o dalszym ponawianiu.
      const updated = await this.prisma.scheduledMessage.update({
        where: { id: scheduledMessageId },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      })

      // Pełny błąd tylko do logów — bez wycieku surowego komunikatu do statusu/klienta.
      this.logger.error(
        `Błąd wysyłki ${scheduledMessageId} (próba ${updated.attempts}/${MAX_ATTEMPTS}): ${(e as Error).message}`,
      )

      if (updated.attempts >= MAX_ATTEMPTS) {
        // Twardy limit — oznacz 'error', zatrzymaj ponawianie.
        await this.prisma.scheduledMessage.updateMany({
          where: { id: scheduledMessageId, tenantId },
          data: { status: 'error' },
        })
        throw new UnrecoverableError('Przekroczono limit prób wysyłki')
      }

      // Cofnij 'sending' -> 'pending', aby kolejna próba (backoff) mogła ponownie zaclaimować.
      await this.prisma.scheduledMessage.updateMany({
        where: { id: scheduledMessageId, tenantId, status: 'sending' },
        data: { status: 'pending' },
      })
      // Rzucamy, by BullMQ ponowił wg backoffu (exponential, delay 30s).
      throw new Error('Wysyłka nieudana — zaplanowano ponowienie')
    }
  }
}
