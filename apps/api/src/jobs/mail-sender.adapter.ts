import { Injectable } from '@nestjs/common'
import { MailService } from '../modules/mail/mail.service.js'
import type { MailSenderPort } from './types.js'
import type { AuthContext } from '../tenancy/types.js'

/**
 * Adapter MAIL_SENDER_PORT nad MailService — wpina REALNĄ wysyłkę SMTP do workera
 * scheduled-send. Wcześniej token był niewpięty => worker startował, ale wysyłka
 * zwracała błąd konfiguracyjny (martwy szew z audytu).
 *
 * payload = treść wiadomości w kształcie sendSchema (zapisana w ScheduledMessage.payload
 * przy planowaniu). MailService.send waliduje payload i scopuje konto po auth.tenantId
 * (404 przy obcym/nieistniejącym koncie) — izolacja zachowana także przy wysyłce z kolejki.
 */
@Injectable()
export class MailServiceSenderAdapter implements MailSenderPort {
  constructor(private readonly mail: MailService) {}

  async sendScheduled(input: {
    tenantId: string
    userId: string
    accountId: string
    payload: unknown
  }): Promise<void> {
    const auth: AuthContext = {
      tenantId: input.tenantId,
      userId: input.userId,
      role: 'owner',
      permissions: [],
    }
    await this.mail.send(auth, input.accountId, input.payload)
  }
}
