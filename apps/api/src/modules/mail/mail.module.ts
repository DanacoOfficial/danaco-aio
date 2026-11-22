// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { MailController } from './mail.controller.js'
import { MailService } from './mail.service.js'
import { ImapEngine } from './imap.engine.js'
import { SmtpEngine } from './smtp.engine.js'

/**
 * Moduł poczty — konektor IMAP/SMTP (migracja z danaco-mail z naprawami z audytu:
 * paginacja po UID, timeouty + Promise.race, 1x retry/reconnect, pula połączeń per-konto z lockiem).
 * Implementuje kanał 'email'. AuthGuard/PermissionsGuard nakładane na poziomie kontrolera.
 */
@Module({
  controllers: [MailController],
  providers: [MailService, ImapEngine, SmtpEngine],
  exports: [MailService],
})
export class MailModule {}
