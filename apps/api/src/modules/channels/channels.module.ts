// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { ChannelsController } from './channels.controller.js'
import { ChannelsService } from './channels.service.js'
import { ConversationStore } from './conversation.store.js'
import { InboundStore } from './inbound.store.js'
import { EmailConnector } from './connectors/email.connector.js'
import { WhatsappConnector } from './connectors/whatsapp.connector.js'
import { MessengerConnector } from './connectors/messenger.connector.js'
import { ChannelAccountsService } from './channel-accounts.service.js'
import { ChannelAccountsController } from './channel-accounts.controller.js'
import { MetaWebhookController } from './meta-webhook.controller.js'
import { MailModule } from '../mail/mail.module.js'
import { MAIL_PORT } from './connectors/mail.port.js'
import { MailServiceMailPortAdapter } from './connectors/mail-port.adapter.js'
import { ImapIngestService } from './imap-ingest.service.js'
// CryptoService/PrismaService pochodzą z globalnego CoreModule (@Global) — nie rejestrujemy tu ponownie.

/**
 * Warstwa kanałów / skrzynka zunifikowana (mail + WhatsApp + Messenger + SMS).
 *
 * - ChannelsService: rejestr konektorów (na razie 'email') + agregacja UnifiedConversation/
 *   UnifiedMessage z modeli Prisma (scope po tenantId).
 * - EmailConnector: adapter ChannelConnector('email'); wysyłkę deleguje przez MailPort
 *   (token MAIL_PORT) — orkiestrator wpina adapter oparty o MailService, dzięki czemu
 *   ChannelsModule NIE zależy od MailModule (brak cyklu).
 *
 * AuthGuard/PermissionsGuard nakładane na poziomie kontrolera (webhooki Meta publiczne).
 * Token MAIL_PORT jest opcjonalny (@Optional w konektorze) — wymaga wpięcia w app.module.ts.
 */
@Module({
  imports: [MailModule], // MailService dla adaptera MAIL_PORT (bezcyklicznie: Mail nie importuje Channels)
  controllers: [ChannelsController, ChannelAccountsController, MetaWebhookController],
  providers: [
    ChannelsService,
    ConversationStore,
    InboundStore,
    EmailConnector,
    WhatsappConnector,
    MessengerConnector,
    ChannelAccountsService,
    // Wpięcie realnej wysyłki SMTP pod token MAIL_PORT (konsumuje EmailConnector).
    { provide: MAIL_PORT, useClass: MailServiceMailPortAdapter },
    // Periodyczny ingest IMAP -> skrzynka zunifikowana (kanał 'email' przestaje być pusty).
    ImapIngestService,
  ],
  exports: [ChannelsService, ConversationStore, ChannelAccountsService],
})
export class ChannelsModule {}
