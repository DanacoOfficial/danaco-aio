// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Lokalne typy warstwy kanałów — lustro kontraktu ChannelConnector z
 * packages/contracts/src/connector.ts. Definiujemy je tu (zamiast importować
 * @danaco-aio/contracts), bo apps/api celowo nie zależy od pakietu contracts
 * w runtime (ten sam wzorzec co moduł mail). Kształty MUSZĄ pozostać zgodne
 * z kontraktem — to stabilna granica między modułami platformy.
 */

export type ChannelType = 'email' | 'whatsapp' | 'messenger' | 'sms' | 'phone' | 'internal'

export type MessageDirection = 'in' | 'out'

export interface UnifiedAddress {
  name?: string
  address: string
}

export interface UnifiedAttachment {
  filename: string
  contentType: string
  size: number
  storageKey?: string
  cid?: string
}

export interface UnifiedMessage {
  id: string
  tenantId: string
  channel: ChannelType
  conversationId: string
  direction: MessageDirection
  from: UnifiedAddress
  to: UnifiedAddress[]
  subject?: string
  bodyText?: string
  bodyHtml?: string
  attachments: UnifiedAttachment[]
  externalId?: string
  sentAt: string
  flags: { seen?: boolean; flagged?: boolean; draft?: boolean }
}

export interface UnifiedConversation {
  id: string
  tenantId: string
  channel: ChannelType
  externalThreadId?: string
  subject?: string
  participants: UnifiedAddress[]
  lastMessageAt: string
  unread: number
}

export interface OutgoingDraft {
  to: UnifiedAddress[]
  cc?: UnifiedAddress[]
  bcc?: UnifiedAddress[]
  subject?: string
  bodyText?: string
  bodyHtml?: string
  attachments?: { filename: string; contentBase64: string; contentType?: string }[]
  inReplyTo?: string
  references?: string[]
}

export interface SendResult {
  externalId?: string
  accepted: string[]
  rejected: string[]
}

export type ConnectorAuthStatus = { connected: boolean; detail?: string }

/** Kontrakt konektora kanału (lustro ChannelConnector). */
export interface ChannelConnector {
  readonly type: ChannelType
  authStatus(accountRef: string): Promise<ConnectorAuthStatus>
  listConversations(accountRef: string, opts?: { limit?: number; offset?: number }): Promise<UnifiedConversation[]>
  listMessages(
    accountRef: string,
    conversationId: string,
    opts?: { limit?: number; offset?: number; search?: string },
  ): Promise<{ total: number; messages: UnifiedMessage[] }>
  getMessage(accountRef: string, conversationId: string, messageId: string): Promise<UnifiedMessage>
  send(accountRef: string, draft: OutgoingDraft): Promise<SendResult>
  receiveWebhook?(payload: unknown): Promise<UnifiedMessage[]>
}
