// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable } from '@nestjs/common'
import { MailService } from '../../mail/mail.service.js'
import type { AuthContext } from '../../../tenancy/types.js'
import type { MailPort, MailPortOutgoing, MailPortSendResult } from './mail.port.js'

/**
 * Adapter MAIL_PORT nad MailService — wpina REALNĄ wysyłkę SMTP do EmailConnector
 * (kanał 'email' w skrzynce zunifikowanej). Wcześniej token MAIL_PORT był niewpięty,
 * więc każda wysyłka z kanału kończyła się błędem 'channel_send_unavailable'.
 *
 * Mapuje MailPortOutgoing -> kształt sendSchema (adresy jako stringi-email) oraz wynik
 * SMTP -> MailPortSendResult. Izolację po auth.tenantId realizuje MailService.loadAccount
 * (404 przy obcym/nieistniejącym koncie).
 */
@Injectable()
export class MailServiceMailPortAdapter implements MailPort {
  constructor(private readonly mail: MailService) {}

  async send(auth: AuthContext, accountId: string, msg: MailPortOutgoing): Promise<MailPortSendResult> {
    const body = {
      to: msg.to.map((a) => a.address),
      cc: msg.cc?.map((a) => a.address),
      bcc: msg.bcc?.map((a) => a.address),
      subject: msg.subject ?? '',
      text: msg.text,
      html: msg.html,
      inReplyTo: msg.inReplyTo,
      references: msg.references,
      attachments: msg.attachments,
    }
    const r = (await this.mail.send(auth, accountId, body)) as {
      messageId?: string
      accepted?: unknown[]
      rejected?: unknown[]
    }
    const toStr = (xs?: unknown[]): string[] =>
      (xs ?? []).map((x) => (typeof x === 'string' ? x : String((x as { address?: string })?.address ?? x)))
    return { messageId: r?.messageId, accepted: toStr(r?.accepted), rejected: toStr(r?.rejected) }
  }
}
