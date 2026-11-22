// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import type {
  ChannelConnector,
  ChannelType,
  ConnectorAuthStatus,
  OutgoingDraft,
  SendResult,
  UnifiedConversation,
  UnifiedMessage,
} from '../types.js'
import type { AuthContext } from '../../../tenancy/types.js'
import { MAIL_PORT, type MailPort, type MailPortAddress } from './mail.port.js'
import { ConversationStore } from '../conversation.store.js'

/**
 * EmailConnector — adapter implementujący ChannelConnector dla kanału 'email'.
 *
 * Odczyt (konwersacje/wiadomości) realizuje przez zunifikowany magazyn (ConversationStore,
 * tj. modele Prisma Conversation/UnifiedMessage scoped po tenantId) — wspólny dla wszystkich kanałów.
 * Wysyłkę deleguje przez MailPort (granica do modułu poczty), aby nie tworzyć cyklu zależności.
 *
 * accountRef = identyfikator konta poczty (EmailAccount.id). Kontekst tenanta przekazujemy
 * osobno przez metody *ForTenant, bo kontrakt ChannelConnector jest framework-agnostyczny
 * i nie zna AuthContext — ChannelsService dostarcza scope.
 */
@Injectable()
export class EmailConnector implements ChannelConnector {
  readonly type: ChannelType = 'email'
  private readonly logger = new Logger(EmailConnector.name)

  constructor(
    private readonly store: ConversationStore,
    @Optional() @Inject(MAIL_PORT) private readonly mailPort?: MailPort,
  ) {}

  // --- Implementacja kontraktu ChannelConnector ---
  // Uwaga: kontrakt nie przenosi tenantId. Te metody są używane tylko gdy connector
  // działa w już zescopowanym kontekście (ustawianym przez withAuth). W praktyce
  // ChannelsService woła warianty *ForTenant z jawnym AuthContext.

  async authStatus(accountRef: string): Promise<ConnectorAuthStatus> {
    return { connected: !!accountRef, detail: this.mailPort ? undefined : 'mail_port_unavailable' }
  }

  async listConversations(): Promise<UnifiedConversation[]> {
    // Wariant bez tenantId nieobsługiwany — agregację robi ChannelsService.listConversationsForTenant.
    return []
  }

  async listMessages(): Promise<{ total: number; messages: UnifiedMessage[] }> {
    return { total: 0, messages: [] }
  }

  async getMessage(_accountRef: string, _conversationId: string, _messageId: string): Promise<UnifiedMessage> {
    throw new Error('use_get_message_for_tenant')
  }

  async send(_accountRef: string, _draft: OutgoingDraft): Promise<SendResult> {
    throw new Error('use_send_for_tenant')
  }

  // --- Warianty z jawnym AuthContext (scope multi-tenant) ---

  /** Status konta poczty (scope: auth.tenantId). */
  async authStatusForTenant(auth: AuthContext, accountRef: string): Promise<ConnectorAuthStatus> {
    if (!this.mailPort) return { connected: false, detail: 'mail_port_unavailable' }
    void auth
    return { connected: !!accountRef }
  }

  /** Konwersacje kanału 'email' tenanta (z zunifikowanego magazynu). */
  async listConversationsForTenant(
    auth: AuthContext,
    opts?: { limit?: number; offset?: number },
  ): Promise<UnifiedConversation[]> {
    return this.store.listConversations(auth, { ...opts, channel: 'email' })
  }

  /** Wiadomości konwersacji (scope: auth.tenantId; konwersacja musi należeć do tenanta). */
  async listMessagesForTenant(
    auth: AuthContext,
    conversationId: string,
    opts?: { limit?: number; offset?: number; search?: string },
  ): Promise<{ total: number; messages: UnifiedMessage[] }> {
    return this.store.listMessages(auth, conversationId, opts)
  }

  async getMessageForTenant(auth: AuthContext, conversationId: string, messageId: string): Promise<UnifiedMessage> {
    return this.store.getMessage(auth, conversationId, messageId)
  }

  /**
   * Wysyłka odpowiedzi w kanale 'email'. Deleguje do MailPort (SMTP), a wynik zapisuje
   * jako UnifiedMessage (kierunek 'out') w zunifikowanym magazynie — spójny widok skrzynki.
   * accountRef = EmailAccount.id (konto, z którego wysyłamy).
   */
  async sendForTenant(
    auth: AuthContext,
    conversationId: string,
    accountRef: string,
    draft: OutgoingDraft,
  ): Promise<SendResult> {
    if (!this.mailPort) {
      this.logger.error('Próba wysyłki bez wpiętego MailPort (token MAIL_PORT)')
      // Komunikat ogólny, bez wycieku szczegółów implementacji do klienta.
      throw new Error('channel_send_unavailable')
    }
    // Konwersacja musi należeć do tenanta — getConversation rzuca 404 przy braku/obcym tenancie.
    const conv = await this.store.getConversation(auth, conversationId)

    let result: { messageId?: string; accepted: string[]; rejected: string[] }
    try {
      result = await this.mailPort.send(auth, accountRef, {
        to: draft.to.map(toMailAddr),
        cc: draft.cc?.map(toMailAddr),
        bcc: draft.bcc?.map(toMailAddr),
        subject: draft.subject ?? conv.subject ?? '',
        text: draft.bodyText,
        html: draft.bodyHtml,
        inReplyTo: draft.inReplyTo,
        references: draft.references,
        attachments: draft.attachments,
      })
    } catch (err) {
      this.logger.error(`Wysyłka e-mail nieudana (tenant=${auth.tenantId}, conv=${conversationId}): ${errMsg(err)}`)
      throw new Error('channel_send_failed')
    }

    // Zapis śladu wychodzącego w zunifikowanym magazynie (best-effort — błąd zapisu nie cofa wysyłki).
    try {
      await this.store.appendOutgoing(auth, {
        conversationId,
        channel: 'email',
        from: { address: accountRef },
        to: draft.to,
        subject: draft.subject ?? conv.subject ?? undefined,
        bodyText: draft.bodyText,
        bodyHtml: draft.bodyHtml,
        externalId: result.messageId,
      })
    } catch (err) {
      this.logger.warn(`Zapis wychodzącej wiadomości do magazynu nieudany: ${errMsg(err)}`)
    }

    return { externalId: result.messageId, accepted: result.accepted, rejected: result.rejected }
  }
}

function toMailAddr(a: { name?: string; address: string }): MailPortAddress {
  return { name: a.name, address: a.address }
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
