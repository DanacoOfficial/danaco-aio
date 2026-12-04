// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common'
import type {
  ChannelType,
  ConnectorAuthStatus,
  OutgoingDraft,
  SendResult,
  UnifiedConversation,
  UnifiedMessage,
} from './types.js'
import type { AuthContext } from '../../tenancy/types.js'
import { ConversationStore } from './conversation.store.js'
import { EmailConnector } from './connectors/email.connector.js'
import { WhatsappConnector } from './connectors/whatsapp.connector.js'
import { MessengerConnector } from './connectors/messenger.connector.js'

/**
 * Wspólny kształt warianta wysyłki z jawnym tenantem — wszystkie konektory komunikatorów
 * implementują sendForTenant o tej samej sygnaturze co EmailConnector.
 */
interface TenantSendCapable {
  sendForTenant(auth: AuthContext, conversationId: string, accountRef: string, draft: OutgoingDraft): Promise<SendResult>
  authStatusForTenant(auth: AuthContext, accountRef: string): Promise<ConnectorAuthStatus>
}

/**
 * ChannelsService — rejestr konektorów + fasada skrzynki zunifikowanej.
 *
 * - Rejestr: na razie tylko 'email' (EmailConnector). Kolejne kanały (whatsapp/messenger)
 *   rejestruje się dokładając konektor implementujący ChannelConnector.
 * - Agregacja: czyta UnifiedConversation/UnifiedMessage z ConversationStore (modele Prisma
 *   Conversation/UnifiedMessage), ZAWSZE scoped po auth.tenantId (izolacja multi-tenant).
 *
 * Konektory framework-agnostyczne (kontrakt ChannelConnector) nie znają AuthContext —
 * dlatego tu mapujemy żądania HTTP (z @CurrentAuth) na warianty *ForTenant konektora
 * albo bezpośrednio na zunifikowany magazyn.
 */
@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name)
  private readonly connectors = new Map<ChannelType, TenantSendCapable>()

  constructor(
    private readonly store: ConversationStore,
    private readonly emailConnector: EmailConnector,
    // Konektory komunikatorów (Faza B). @Optional, by istniejące testy (new ChannelsService(store, email))
    // oraz konfiguracje bez tych konektorów nadal działały. DI dostarczy je z ChannelsModule.
    @Optional() private readonly whatsappConnector?: WhatsappConnector,
    @Optional() private readonly messengerConnector?: MessengerConnector,
  ) {
    // Rejestracja konektorów dostępnych w tej fazie.
    this.connectors.set('email', emailConnector)
    if (whatsappConnector) this.connectors.set('whatsapp', whatsappConnector)
    if (messengerConnector) this.connectors.set('messenger', messengerConnector)
  }

  /** Lista zarejestrowanych kanałów (np. do UI). */
  listChannels(): ChannelType[] {
    return [...this.connectors.keys()]
  }

  private connectorFor(channel: ChannelType): TenantSendCapable {
    const c = this.connectors.get(channel)
    if (!c) throw new BadRequestException({ error: 'channel_not_supported', detail: channel })
    return c
  }

  // ---------- agregacja skrzynki (wszystkie kanały) ----------

  /** Konwersacje tenanta; opcjonalnie filtr po kanale. Scope: auth.tenantId. */
  async listConversations(
    auth: AuthContext,
    opts?: { channel?: ChannelType; limit?: number; offset?: number },
  ): Promise<{ conversations: UnifiedConversation[] }> {
    const conversations = await this.store.listConversations(auth, opts)
    return { conversations }
  }

  /** Wiadomości konwersacji (scope: auth.tenantId; 404 gdy konwersacja obca/nieistniejąca). */
  async listMessages(
    auth: AuthContext,
    conversationId: string,
    opts?: { limit?: number; offset?: number; search?: string },
  ): Promise<{ total: number; messages: UnifiedMessage[] }> {
    return this.store.listMessages(auth, conversationId, opts)
  }

  // ---------- operacje kanałowe (delegacja do konektora) ----------

  /** Status uwierzytelnienia konta w kanale. */
  async authStatus(auth: AuthContext, channel: ChannelType, accountRef: string): Promise<ConnectorAuthStatus> {
    return this.connectorFor(channel).authStatusForTenant(auth, accountRef)
  }

  /**
   * Wysyłka odpowiedzi w konwersacji. Ustala kanał z konwersacji i deleguje do właściwego konektora.
   * accountRef = identyfikator konta kanału (dla 'email' = EmailAccount.id), z którego wysyłamy.
   */
  async send(
    auth: AuthContext,
    conversationId: string,
    accountRef: string,
    draft: OutgoingDraft,
  ): Promise<SendResult> {
    const conv = await this.store.getConversation(auth, conversationId)
    const connector = this.connectorFor(conv.channel)
    return connector.sendForTenant(auth, conversationId, accountRef, draft)
  }

  // ---------- webhooki przychodzące (whatsapp/messenger) ----------

  /**
   * Szkielet odbioru webhooka kanału Meta (whatsapp/messenger).
   * TODO (kolejna faza): normalizacja payloadu -> UnifiedMessage + upsert konwersacji
   * w ConversationStore (scope po tenantId wyznaczonym z mapowania konta/numeru/strony).
   * Na razie tylko waliduje provider i loguje przyjęcie — bez przetwarzania.
   */
  async receiveWebhook(provider: string, payload: unknown): Promise<{ accepted: boolean; provider: string }> {
    const supported = new Set(['whatsapp', 'messenger'])
    if (!supported.has(provider)) {
      throw new BadRequestException({ error: 'webhook_provider_not_supported', detail: provider })
    }
    // Nie logujemy surowego payloadu (może zawierać dane wrażliwe / PII).
    this.logger.log(`Przyjęto webhook kanału '${provider}' (normalizacja: TODO)`)
    void payload
    return { accepted: true, provider }
  }
}
