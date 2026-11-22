// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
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
import { ConversationStore } from '../conversation.store.js'
import { InboundStore } from '../inbound.store.js'
import { ChannelAccountsService, type ResolvedAccount } from '../channel-accounts.service.js'
import { graphBaseUrl, graphRequest } from './meta-graph.js'

/**
 * MessengerConnector — adapter ChannelConnector dla kanału 'messenger' (Messenger Send API / Meta Graph).
 *
 * SZCZERZE: działa dopiero po podaniu poświadczeń Meta na koncie kanału (ChannelAccount):
 *   - Page Access Token (ChannelAccount.tokenEnc, deszyfrowany aad=tenantId),
 *   - config.pageId (Facebook Page ID),
 *   - config.appSecret (App Secret — do weryfikacji podpisu webhooka X-Hub-Signature-256).
 * Bez konta/poświadczeń metody *ForTenant rzucają 'channel_not_configured'.
 *
 * Odczyt skrzynki przez wspólny ConversationStore (Prisma, scope tenantId). Wysyłka i odbiór
 * przez Graph API (fetch, meta-graph.ts). externalThreadId konwersacji = PSID rozmówcy.
 */
@Injectable()
export class MessengerConnector implements ChannelConnector {
  readonly type: ChannelType = 'messenger'
  private readonly logger = new Logger(MessengerConnector.name)

  constructor(
    private readonly store: ConversationStore,
    private readonly inbound: InboundStore,
    private readonly accounts: ChannelAccountsService,
  ) {}

  // --- Kontrakt framework-agnostyczny (bez tenantId): warianty *ForTenant ---
  async authStatus(): Promise<ConnectorAuthStatus> {
    return { connected: false, detail: 'use_auth_status_for_tenant' }
  }
  async listConversations(): Promise<UnifiedConversation[]> {
    return []
  }
  async listMessages(): Promise<{ total: number; messages: UnifiedMessage[] }> {
    return { total: 0, messages: [] }
  }
  async getMessage(): Promise<UnifiedMessage> {
    throw new Error('use_get_message_for_tenant')
  }
  async send(): Promise<SendResult> {
    throw new Error('use_send_for_tenant')
  }

  // --- Warianty z jawnym AuthContext ---

  /** Status połączenia konta Messenger = GET /me (tożsamość Page po tokenie). */
  async authStatusForTenant(auth: AuthContext, accountRef: string): Promise<ConnectorAuthStatus> {
    const acc = await this.accounts.resolveForTenant(auth, accountRef, 'messenger').catch(() => null)
    if (!acc) return { connected: false, detail: 'channel_not_configured' }

    const url = `${graphBaseUrl(acc.config.graphVersion)}/me?fields=id,name`
    const r = await graphRequest<{ id?: string; name?: string }>(url, acc.token)
    if (!r.ok) {
      this.logger.warn(`Messenger authStatus nieudany (tenant=${auth.tenantId}, acc=${accountRef}): ${r.errorCode}`)
      return { connected: false, detail: r.errorCode === 'timeout' ? 'graph_timeout' : 'graph_auth_failed' }
    }
    // Jeśli skonfigurowano pageId, potwierdź zgodność tożsamości tokenu z Page.
    if (acc.config.pageId && r.data?.id && r.data.id !== acc.config.pageId) {
      return { connected: false, detail: 'page_id_mismatch' }
    }
    return { connected: true, detail: r.data?.name ?? r.data?.id }
  }

  async listConversationsForTenant(
    auth: AuthContext,
    opts?: { limit?: number; offset?: number },
  ): Promise<UnifiedConversation[]> {
    return this.store.listConversations(auth, { ...opts, channel: 'messenger' })
  }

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
   * Wysyłka wiadomości przez Messenger Send API (POST /{pageId}/messages).
   * accountRef = ChannelAccount.id. Odbiorca = draft.to[0].address (PSID rozmówcy).
   * messaging_type RESPONSE — odpowiedź w oknie 24h (najczęstszy przypadek skrzynki obsługi).
   */
  async sendForTenant(
    auth: AuthContext,
    conversationId: string,
    accountRef: string,
    draft: OutgoingDraft,
  ): Promise<SendResult> {
    const acc = await this.accounts.resolveForTenant(auth, accountRef, 'messenger')
    if (!acc.config.pageId) throw new Error('channel_not_configured')
    const conv = await this.store.getConversation(auth, conversationId)

    const recipient = draft.to[0]?.address
    if (!recipient) throw new Error('missing_recipient')
    const text = draft.bodyText ?? draft.subject ?? ''

    const url = `${graphBaseUrl(acc.config.graphVersion)}/${encodeURIComponent(acc.config.pageId)}/messages`
    const r = await graphRequest<{ message_id?: string; recipient_id?: string }>(url, acc.token, {
      method: 'POST',
      body: {
        messaging_type: 'RESPONSE',
        recipient: { id: recipient },
        message: { text },
      },
    })
    if (!r.ok) {
      this.logger.error(`Messenger send nieudany (tenant=${auth.tenantId}, conv=${conversationId}): ${r.errorCode}`)
      throw new Error('channel_send_failed')
    }
    const externalId = r.data?.message_id

    try {
      await this.store.appendOutgoing(auth, {
        conversationId,
        channel: 'messenger',
        from: { address: acc.config.pageId },
        to: draft.to,
        subject: conv.subject ?? undefined,
        bodyText: text,
        externalId,
      })
    } catch (err) {
      this.logger.warn(`Zapis wychodzącej Messenger do magazynu nieudany: ${errMsg(err)}`)
    }

    return { externalId, accepted: [recipient], rejected: [] }
  }

  /**
   * Normalizacja webhooka Messenger -> UnifiedMessage[] + zapis (InboundStore, scope tenantId).
   * Wywoływane po weryfikacji podpisu i ustaleniu tenanta (przez resolved account/pageId).
   *
   * Struktura: entry[].messaging[] z .sender.id (PSID), .message.text, .timestamp.
   * Echo (wiadomości wysłane przez stronę, message.is_echo) oraz delivery/read pomijamy.
   */
  async receiveForTenant(auth: AuthContext, acc: ResolvedAccount, payload: unknown): Promise<UnifiedMessage[]> {
    const parsed = parseMessengerPayload(payload)
    if (!parsed.length) return []

    const saved: UnifiedMessage[] = []
    for (const m of parsed) {
      try {
        const conv = await this.inbound.upsertConversation(auth, {
          channel: 'messenger',
          externalThreadId: m.from,
          subject: undefined,
        })
        const msg = await this.inbound.appendIncoming(auth, {
          conversationId: conv.id,
          channel: 'messenger',
          from: { address: m.from },
          to: [{ address: acc.config.pageId ?? '' }],
          bodyText: m.text,
          externalId: m.externalId,
          sentAt: m.sentAt,
        })
        saved.push(msg)
      } catch (err) {
        this.logger.warn(`Normalizacja/zapis Messenger nieudany (tenant=${auth.tenantId}): ${errMsg(err)}`)
      }
    }
    return saved
  }

  async receiveWebhook(_payload: unknown): Promise<UnifiedMessage[]> {
    return []
  }
}

/** Wyciąg wiadomości przychodzących z payloadu Messenger (czysta funkcja — testowalna). */
export function parseMessengerPayload(payload: unknown): {
  from: string
  text?: string
  externalId?: string
  sentAt?: string
}[] {
  const p = payload as
    | {
        object?: string
        entry?: {
          messaging?: {
            sender?: { id?: string }
            recipient?: { id?: string }
            timestamp?: number
            message?: { mid?: string; text?: string; is_echo?: boolean }
          }[]
        }[]
      }
    | undefined
  if (!p?.entry?.length) return []

  const out: { from: string; text?: string; externalId?: string; sentAt?: string }[] = []
  for (const entry of p.entry) {
    for (const ev of entry.messaging ?? []) {
      const msg = ev.message
      if (!msg || msg.is_echo) continue // pomijamy echo i zdarzenia bez treści (delivery/read)
      const from = ev.sender?.id
      if (!from) continue
      out.push({
        from,
        text: msg.text,
        externalId: msg.mid,
        sentAt: ev.timestamp ? new Date(ev.timestamp).toISOString() : undefined,
      })
    }
  }
  return out
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
