// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { Queue, type ConnectionOptions } from 'bullmq'
import { Redis, type RedisOptions } from 'ioredis'
import { AppConfig } from '../core/config.service.js'
import {
  SCHEDULED_SEND_QUEUE,
  type ScheduledSendJobData,
} from './types.js'

/**
 * Producent kolejek (BullMQ/Redis). Właściciel połączenia Redis i instancji Queue.
 *
 * Naprawy z audytu względem dawnego danaco-mail (scheduler.ts):
 *  - zamiast pollingu co 30s i ręcznego stanu 'sending' używamy jobów OPÓŹNIONYCH
 *    (delay), które BullMQ uruchamia dokładnie w terminie,
 *  - graceful degradation: gdy Redis jest niedostępny, NIE wywracamy startu aplikacji
 *    (logujemy i działamy w trybie bez kolejki — wysyłka natychmiastowa nadal działa),
 *  - jednorazowy retry/reconnect realizowany przez politykę BullMQ (attempts + backoff)
 *    konfigurowaną tu na poziomie domyślnych opcji jobu.
 */
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name)
  private connection?: Redis
  private scheduledSendQueue?: Queue
  private available = false

  constructor(private readonly cfg: AppConfig) {}

  async onModuleInit(): Promise<void> {
    try {
      // maxRetriesPerRequest=null jest wymagane przez BullMQ dla połączeń współdzielonych.
      const opts: RedisOptions = {
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
        // Nie blokuj startu nieskończonym ponawianiem — po kilku próbach odpuść,
        // aby tryb "bez kolejki" mógł działać (graceful).
        retryStrategy: (times: number) => (times > 5 ? null : Math.min(times * 200, 2000)),
        lazyConnect: true,
      }
      this.connection = new Redis(this.cfg.redisUrl, opts)

      this.connection.on('error', (err) => {
        // Loguj, ale nie rzucaj — w przeciwnym razie nieobsłużony błąd ubiłby proces.
        this.logger.warn(`Redis (kolejka) — błąd połączenia: ${err.message}`)
      })

      await this.connection.connect()

      this.scheduledSendQueue = new Queue(SCHEDULED_SEND_QUEUE, {
        connection: this.asBullConnection(this.connection),
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 30_000 },
          // Sprzątanie po zakończonych jobach (nie zaśmiecaj Redisa).
          removeOnComplete: { age: 24 * 3600, count: 1000 },
          removeOnFail: { age: 7 * 24 * 3600 },
        },
      })

      this.available = true
      this.logger.log(`Kolejka '${SCHEDULED_SEND_QUEUE}' gotowa (Redis: ${this.redactedUrl()})`)
    } catch (e) {
      // Graceful: Redis niedostępny — nie wywracamy startu.
      this.available = false
      this.logger.warn(
        `Redis niedostępny przy starcie — kolejka wyłączona (tryb bez schedulera). ` +
          `Wysyłka natychmiastowa działa, zaplanowana nie zostanie zakolejkowana. Szczegóły: ${(e as Error).message}`,
      )
    }
  }

  async onModuleDestroy(): Promise<void> {
    try {
      await this.scheduledSendQueue?.close()
    } catch (e) {
      this.logger.warn(`Zamknięcie kolejki: ${(e as Error).message}`)
    }
    try {
      await this.connection?.quit()
    } catch {
      // ignoruj
    }
  }

  /** Czy kolejka jest dostępna (Redis podłączony). */
  isAvailable(): boolean {
    return this.available && !!this.scheduledSendQueue
  }

  /**
   * Połączenie Redis dla workerów (współdzielone), w typie akceptowanym przez BullMQ.
   * Most typów: api używa ioredis 5.11.x, a BullMQ rozwiązuje własną kopię ioredis 5.10.x —
   * instancje są zgodne w runtime, więc mostkujemy typ w jednym miejscu (asBullConnection).
   */
  getConnection(): ConnectionOptions | undefined {
    return this.connection ? this.asBullConnection(this.connection) : undefined
  }

  /** Most typu: instancja ioredis -> ConnectionOptions BullMQ (zgodne w runtime). */
  private asBullConnection(redis: Redis): ConnectionOptions {
    return redis as unknown as ConnectionOptions
  }

  /**
   * Producent: planuje wysyłkę zaplanowanej wiadomości jako job OPÓŹNIONY.
   *
   * @param scheduledMessageId  id rekordu ScheduledMessage
   * @param tenantId            tenant (izolacja multi-tenant)
   * @param sendAt              moment wysyłki (delay liczony względem teraz)
   * @returns                   true jeśli zakolejkowano; false gdy Redis niedostępny
   */
  async enqueueScheduledSend(
    scheduledMessageId: string,
    tenantId: string,
    sendAt: Date,
  ): Promise<boolean> {
    if (!this.scheduledSendQueue) {
      this.logger.warn(
        `Pominięto kolejkowanie wysyłki ${scheduledMessageId} — kolejka niedostępna (Redis off).`,
      )
      return false
    }

    const delay = Math.max(0, sendAt.getTime() - Date.now())
    try {
      await this.scheduledSendQueue.add(
        'send',
        { scheduledMessageId, tenantId },
        {
          delay,
          // Deterministyczne jobId — idempotencja: ponowne kolejkowanie tego samego
          // rekordu nie tworzy duplikatu wysyłki.
          jobId: `sched:${scheduledMessageId}`,
        },
      )
      this.logger.log(
        `Zakolejkowano wysyłkę ${scheduledMessageId} (tenant=${tenantId}) za ${Math.round(delay / 1000)}s`,
      )
      return true
    } catch (e) {
      this.logger.error(
        `Nie udało się zakolejkować wysyłki ${scheduledMessageId}: ${(e as Error).message}`,
      )
      return false
    }
  }

  /**
   * Anuluje zakolejkowany (jeszcze niewykonany) job wysyłki.
   * Bezpieczne, gdy job nie istnieje lub Redis niedostępny.
   */
  async cancelScheduledSend(scheduledMessageId: string): Promise<void> {
    if (!this.scheduledSendQueue) return
    try {
      const job = await this.scheduledSendQueue.getJob(`sched:${scheduledMessageId}`)
      await job?.remove()
    } catch (e) {
      this.logger.warn(
        `Nie udało się usunąć jobu wysyłki ${scheduledMessageId}: ${(e as Error).message}`,
      )
    }
  }

  private redactedUrl(): string {
    try {
      const u = new URL(this.cfg.redisUrl)
      if (u.password) u.password = '***'
      return u.toString()
    } catch {
      return 'redis://***'
    }
  }
}
