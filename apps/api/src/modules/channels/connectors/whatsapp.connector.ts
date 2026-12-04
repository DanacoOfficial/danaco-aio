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
 * WhatsappConnector — adapter ChannelConnector dla kanału 'whatsapp' (WhatsApp Cloud API / Meta Graph).
 *
 * SZCZERZE: działa dopiero po podaniu poświadczeń Meta na koncie kanału (ChannelAccount):
 *   - token WABA (ChannelAccount.tokenEnc, deszyfrowany aad=tenantId),
 *   - config.phoneNumberId (Phone Number ID z WhatsApp Cloud API),
 *   - config.appSecret (App Secret aplikacji Meta — do weryfikacji podpisu webhooka).
 * Bez konta/poświadczeń metody *ForTenant rzucają 'channel_not_configured'.
 *
 * Odczyt skrzynki idzie przez wspólny ConversationStore (modele Prisma scoped po tenantId).
 * Wysyłka i odbiór (webhook) rozmawiają z Graph API przez fetch (meta-graph.ts).
 */
@Injectable()
export class WhatsappConnector implements ChannelConnector {
  readonly type: ChannelType = 'whatsapp'
  private readonly logger = new Logger(WhatsappConnector.name)

  constructor(
    private readonly store: ConversationStore,
    private readonly inbound: InboundStore,
    private readonly accounts: ChannelAccountsService,
  ) {}

  // --- Kontrakt framework-agnostyczny (bez tenantId): używamy wariantów *ForTenant ---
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

  // --- Warianty z jawnym AuthContext (scope multi-tenant) ---

  /** Status połączenia konta WhatsApp = sprawdzenie Phone Number Info w Graph API. */
  async authStatusForTenant(auth: AuthContext, accountRef: string): Promise<ConnectorAuthStatus> {
    const acc = await this.accounts.resolveForTenant(auth, accountRef, 'whatsapp').catch(() => null)
    if (!acc) return { connected: false, detail: 'channel_not_configured' }
    const phoneNumberId = acc.config.phoneNumberId
    if (!phoneNumberId) return { connected: false, detail: 'missing_phone_number_id' }

    const url = `${graphBaseUrl(acc.config.graphVersion)}/${encodeURIComponent(phoneNumberId)}?fields=verified_name,display_phone_number,quality_rating`
    const r = await graphRequest<{ display_phone_number?: string; verified_name?: string }>(url, acc.token)
    if (!r.ok) {
      this.logger.warn(`WhatsApp authStatus nieudany (tenant=${auth.tenantId}, acc=${accountRef}): ${r.errorCode}`)
      return { connected: false, detail: r.errorCode === 'timeout' ? 'graph_timeout' : 'graph_auth_failed' }
    }
    return { connected: true, detail: r.data?.display_phone_number ?? r.data?.verified_name }
  }

  async listConversationsForTenant(
    auth: AuthContext,
    opts?: { limit?: number; offset?: number },
  ): Promise<UnifiedConversation[]> {
    return this.store.listConversations(auth, { ...opts, channel: 'whatsapp' })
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
   * Wysyłka wiadomości tekstowej przez WhatsApp Cloud API (POST /{phoneNumberId}/messages).
   * accountRef = ChannelAccount.id. Odbiorca brany z draft.to[0].address (numer w formacie E.164 bez '+').
   */
  async sendForTenant(
    auth: AuthContext,
    conversationId: string,
    accountRef: string,
    draft: OutgoingDraft,
  ): Promise<SendResult> {
    const acc = await this.accounts.resolveForTenant(auth, accountRef, 'whatsapp')
    if (!acc.config.phoneNumberId) throw new Error('channel_not_configured')
    // Konwersacja musi należeć do tenanta (404 przy obcej/nieistniejącej).
    const conv = await this.store.getConversation(auth, conversationId)

    const recipient = draft.to[0]?.address
    if (!recipient) throw new Error('missing_recipient')
    const text = draft.bodyText ?? draft.subject ?? ''

    const url = `${graphBaseUrl(acc.config.graphVersion)}/${encodeURIComponent(acc.config.phoneNumberId)}/messages`
    const r = await graphRequest<{ messages?: { id: string }[] }>(url, acc.token, {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'text',
        text: { body: text },
      },
    })
    if (!r.ok) {
      this.logger.error(`WhatsApp send nieudany (tenant=${auth.tenantId}, conv=${conversationId}): ${r.errorCode}`)
      throw new Error('channel_send_failed')
    }
    const externalId = r.data?.messages?.[0]?.id

    // Ślad wychodzący w zunifikowanym magazynie (best-effort).
    try {
      await this.store.appendOutgoing(auth, {
        conversationId,
        channel: 'whatsapp',
        from: { address: acc.config.phoneNumberId },
        to: draft.to,
        subject: conv.subject ?? undefined,
        bodyText: text,
        externalId,
      })
    } catch (err) {
      this.logger.warn(`Zapis wychodzącej WhatsApp do magazynu nieudany: ${errMsg(err)}`)
    }

    return { externalId, accepted: [recipient], rejected: [] }
  }

  /**
   * Normalizacja webhooka WhatsApp Cloud API -> UnifiedMessage[] + zapis przez ConversationStore.
   * Wywoływane z warstwy wyżej już po weryfikacji podpisu i ustaleniu tenanta (przez resolved account).
   *
   * Struktura payloadu: entry[].changes[].value.messages[] + .contacts[] + .metadata.phone_number_id.
   * Tylko wiadomości przychodzące (kierunek 'in'). Statusy delivery ignorujemy (brak treści).
   */
  async receiveForTenant(auth: AuthContext, acc: ResolvedAccount, payload: unknown): Promise<UnifiedMessage[]> {
    const parsed = parseWhatsappPayload(payload)
    if (!parsed.length) return []

    const saved: UnifiedMessage[] = []
    for (const m of parsed) {
      try {
        const conv = await this.inbound.upsertConversation(auth, {
          channel: 'whatsapp',
          externalThreadId: m.from,
          subject: undefined,
        })
        const msg = await this.inbound.appendIncoming(auth, {
          conversationId: conv.id,
          channel: 'whatsapp',
          from: { address: m.from, name: m.fromName },
          to: [{ address: acc.config.phoneNumberId ?? '' }],
          bodyText: m.text,
          externalId: m.externalId,
          sentAt: m.sentAt,
        })
        saved.push(msg)
      } catch (err) {
        this.logger.warn(`Normalizacja/zapis WhatsApp nieudany (tenant=${auth.tenantId}): ${errMsg(err)}`)
      }
    }
    return saved
  }

  /** Wariant kontraktowy: bez kontekstu tenanta nie potrafimy znormalizować (potrzebny scope). */
  async receiveWebhook(_payload: unknown): Promise<UnifiedMessage[]> {
    return []
  }
}

/** Wyciąg wiadomości przychodzących z payloadu WhatsApp (czysta funkcja — testowalna bez Nest/DB). */
export function parseWhatsappPayload(payload: unknown): {
  from: string
  fromName?: string
  text?: string
  externalId?: string
  sentAt?: string
}[] {
  const p = payload as
    | {
        object?: string
        entry?: {
          changes?: {
            value?: {
              contacts?: { wa_id?: string; profile?: { name?: string } }[]
              messages?: {
                from?: string
                id?: string
                timestamp?: string
                type?: string
                text?: { body?: string }
                button?: { text?: string }
                interactive?: { list_reply?: { title?: string }; button_reply?: { title?: string } }
              }[]
            }
          }[]
        }[]
      }
    | undefined
  if (!p?.entry?.length) return []

  const out: { from: string; fromName?: string; text?: string; externalId?: string; sentAt?: string }[] = []
  for (const entry of p.entry) {
    for (const change of entry.changes ?? []) {
      const value = change.value
      if (!value?.messages?.length) continue
      const nameByWaId = new Map<string, string>()
      for (const c of value.contacts ?? []) {
        if (c.wa_id && c.profile?.name) nameByWaId.set(c.wa_id, c.profile.name)
      }
      for (const msg of value.messages) {
        if (!msg.from) continue
        const text =
          msg.text?.body ??
          msg.button?.text ??
          msg.interactive?.list_reply?.title ??
          msg.interactive?.button_reply?.title ??
          (msg.type ? `[${msg.type}]` : undefined)
        out.push({
          from: msg.from,
          fromName: nameByWaId.get(msg.from),
          text,
          externalId: msg.id,
          sentAt: msg.timestamp ? new Date(Number(msg.timestamp) * 1000).toISOString() : undefined,
        })
      }
    }
  }
  return out
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
