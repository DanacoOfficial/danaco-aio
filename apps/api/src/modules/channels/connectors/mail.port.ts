// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import type { AuthContext } from '../../../tenancy/types.js'

/**
 * MailPort — lekki port (granica) między warstwą kanałów a modułem poczty.
 * EmailConnector deleguje wysyłkę przez ten port, dzięki czemu ChannelsModule
 * NIE zależy bezpośrednio od MailModule (brak cyklu importów / zależności DI).
 *
 * Wiązanie: orkiestrator dostarcza adapter implementujący MailPort (np. oparty o MailService)
 * pod tokenem MAIL_PORT w app.module.ts. Gdy port nie jest wpięty, EmailConnector zgłasza
 * czytelny błąd 'mail_port_unavailable' zamiast się wywalać.
 */

/** Adresat/nadawca w postaci akceptowanej przez warstwę poczty (SMTP). */
export interface MailPortAddress {
  name?: string
  address: string
}

/** Wiadomość wychodząca przekazywana do warstwy poczty. */
export interface MailPortOutgoing {
  to: MailPortAddress[]
  cc?: MailPortAddress[]
  bcc?: MailPortAddress[]
  subject?: string
  text?: string
  html?: string
  inReplyTo?: string
  references?: string[]
  attachments?: { filename: string; contentBase64: string; contentType?: string }[]
}

/** Wynik wysyłki z warstwy poczty (SMTP). */
export interface MailPortSendResult {
  messageId?: string
  accepted: string[]
  rejected: string[]
}

/**
 * Kontrakt portu poczty. Implementacja MUSI scopować operacje po auth.tenantId.
 * accountId odpowiada modelowi EmailAccount (konto poczty tenanta).
 */
export interface MailPort {
  /** Wysyła wiadomość przez wskazane konto poczty (scope: auth.tenantId). */
  send(auth: AuthContext, accountId: string, msg: MailPortOutgoing): Promise<MailPortSendResult>
}

/** Token DI dla MailPort — orkiestrator wiąże pod nim adapter MailService. */
export const MAIL_PORT = Symbol('MAIL_PORT')
