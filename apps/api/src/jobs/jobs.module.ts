// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { QueueService } from './queue.service.js'
import { ScheduledSendWorker } from './scheduled-send.worker.js'
import { MailModule } from '../modules/mail/mail.module.js'
import { MAIL_SENDER_PORT } from './types.js'
import { MailServiceSenderAdapter } from './mail-sender.adapter.js'
import { ScheduledMailService } from './scheduled-mail.service.js'
import { ScheduledMailController } from './scheduled-mail.controller.js'

/**
 * Moduł kolejki zadań + scheduler (BullMQ/Redis).
 *
 * - QueueService: producent (enqueueScheduledSend) + właściciel połączenia Redis.
 * - ScheduledSendWorker: konsument kolejki 'scheduled-send' (atomowy claim,
 *   retry z limitem + backoff, reset wiszących 'sending' przy starcie).
 *
 * Eksportuje QueueService, aby moduły domenowe (np. Mail) mogły kolejkować wysyłkę.
 *
 * WPINANIE (needsWiring):
 *  - Orkiestrator dodaje JobsModule do imports w app.module.ts.
 *  - Implementację wysyłki (MAIL_SENDER_PORT) dostarcza warstwa poczty i wpina ją
 *    orkiestrator providerem pod tokenem MAIL_SENDER_PORT (worker zależy od portu,
 *    nie od MailService — brak cyklu importów).
 *
 * Graceful: gdy Redis jest niedostępny, moduł NIE wywraca startu (QueueService loguje
 * i przechodzi w tryb bez kolejki; worker pozostaje nieaktywny).
 */
@Module({
  imports: [MailModule], // MailService dla adaptera MAIL_SENDER_PORT (Mail NIE importuje Jobs — brak cyklu)
  controllers: [ScheduledMailController],
  providers: [
    QueueService,
    ScheduledSendWorker,
    ScheduledMailService,
    // Wpięcie realnej wysyłki SMTP pod token MAIL_SENDER_PORT (konsumuje worker scheduled-send).
    { provide: MAIL_SENDER_PORT, useClass: MailServiceSenderAdapter },
  ],
  exports: [QueueService],
})
export class JobsModule {}
