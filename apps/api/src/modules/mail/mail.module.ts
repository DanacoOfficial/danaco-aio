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
