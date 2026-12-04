// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import nodemailer from 'nodemailer'
import type { EngineAccount } from './imap.engine.js'
import { ImapEngine } from './imap.engine.js'

/**
 * Silnik SMTP (migracja z danaco-mail/server/src/mail/smtp.ts) z naprawami z audytu:
 *  - twarde timeouty nodemailer (connectionTimeout/greetingTimeout/socketTimeout) + Promise.race,
 *  - Logger po stronie serwera; do klienta tylko ogólny komunikat (SmtpError),
 *  - po wysyłce próbujemy (best-effort) dograć kopię do folderu Wysłane przez ImapEngine.
 */

/** Konfiguracja SMTP używana przez silnik (hasło już odszyfrowane). */
export interface SmtpAccount extends EngineAccount {
  fromName: string
  replyTo: string
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStarttls: boolean
}

export interface OutgoingMessage {
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  html?: string
  text?: string
  inReplyTo?: string
  references?: string[]
  attachments?: { filename: string; content: Buffer; contentType?: string }[]
  priority?: 'high' | 'normal' | 'low'
  sensitivity?: string
  readReceipt?: boolean
  replyTo?: string
}

export class SmtpError extends Error {
  constructor(public readonly code = 'smtp_error') {
    super(code)
    this.name = 'SmtpError'
  }
}

const SMTP_TIMEOUTS = { connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 60_000 } as const
const OP_TIMEOUT_MS = 90_000

function buildCommon(a: SmtpAccount, msg: OutgoingMessage) {
  const headers: Record<string, string> = {}
  if (msg.sensitivity && msg.sensitivity !== 'normal') headers['Sensitivity'] = msg.sensitivity
  if (msg.readReceipt) {
    headers['Disposition-Notification-To'] = a.email
    headers['Return-Receipt-To'] = a.email
  }
  return {
    from: a.fromName ? { name: a.fromName, address: a.email } : a.email,
    replyTo: msg.replyTo || a.replyTo || undefined,
    to: msg.to,
    cc: msg.cc,
    bcc: msg.bcc,
    subject: msg.subject,
    html: msg.html || undefined,
    text: msg.text || undefined,
    inReplyTo: msg.inReplyTo,
    references: msg.references,
    attachments: msg.attachments,
    priority: msg.priority && msg.priority !== 'normal' ? msg.priority : undefined,
    headers: Object.keys(headers).length ? headers : undefined,
  }
}

@Injectable()
export class SmtpEngine {
  private readonly logger = new Logger(SmtpEngine.name)
  // wstrzykiwane przez MailModule (provider z useFactory albo property injection w serwisie)
  constructor(private readonly imap: ImapEngine) {}

  private transport(a: SmtpAccount) {
    return nodemailer.createTransport({
      host: a.smtpHost,
      port: a.smtpPort,
      secure: a.smtpSecure,
      requireTLS: !a.smtpSecure && a.smtpStarttls,
      auth: { user: a.username, pass: a.password },
      ...SMTP_TIMEOUTS,
    })
  }

  private async race<T>(op: Promise<T>, label: string, ms = OP_TIMEOUT_MS): Promise<T> {
    let timer: NodeJS.Timeout
    const guard = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`smtp_timeout:${label}`)), ms)
      if (typeof timer.unref === 'function') timer.unref()
    })
    try {
      return await Promise.race([op, guard])
    } finally {
      clearTimeout(timer!)
    }
  }

  async sendMail(a: SmtpAccount, msg: OutgoingMessage) {
    const transport = this.transport(a)
    const common = buildCommon(a, msg)
    try {
      const info = await this.race(transport.sendMail(common), 'send')
      // best-effort: dograj kopię do folderu Wysłane (nie blokuje sukcesu wysyłki)
      try {
        const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: '\r\n' })
        const built: any = await builder.sendMail({ ...common, messageId: info.messageId })
        await this.imap.appendToSpecial(a, '\\Sent', /sent|wys[lł]/i, built.message as Buffer, ['\\Seen'])
      } catch (e) {
        this.logger.warn(`SMTP ${a.email}: nie udało się zapisać kopii w Wysłane (${String((e as any)?.message || e)})`)
      }
      return { messageId: info.messageId, accepted: info.accepted, rejected: info.rejected }
    } catch (e) {
      this.logger.error(`SMTP ${a.email}: błąd wysyłki (${String((e as any)?.message || e)})`)
      throw new SmtpError()
    } finally {
      transport.close()
    }
  }

  /** Zapisuje wersję roboczą jako surową wiadomość w folderze Szkice przez ImapEngine. */
  async saveDraft(a: SmtpAccount, msg: OutgoingMessage) {
    try {
      const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: '\r\n' })
      const built: any = await builder.sendMail(buildCommon(a, msg) as any)
      await this.imap.appendToSpecial(a, '\\Drafts', /draft|robocz/i, built.message as Buffer, ['\\Draft'])
      return { ok: true }
    } catch (e) {
      this.logger.error(`SMTP ${a.email}: błąd zapisu szkicu (${String((e as any)?.message || e)})`)
      throw new SmtpError('draft_failed')
    }
  }

  async verify(a: SmtpAccount): Promise<{ ok: true }> {
    const transport = this.transport(a)
    try {
      await this.race(transport.verify(), 'verify')
      return { ok: true }
    } catch (e) {
      this.logger.warn(`SMTP test ${a.email}: ${String((e as any)?.message || e)}`)
      throw new SmtpError('smtp_test_failed')
    } finally {
      transport.close()
    }
  }
}
