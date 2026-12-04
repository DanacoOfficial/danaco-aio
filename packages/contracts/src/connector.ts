// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa konektorów — jednolita abstrakcja na wszystkie kanały komunikacji:
 * e-mail (IMAP/SMTP), WhatsApp Cloud, Messenger, SMS/telefon, oraz integracje (DeepL, Claude).
 * Skrzynka zunifikowana renderuje UnifiedMessage niezależnie od kanału.
 */

export type ChannelType = 'email' | 'whatsapp' | 'messenger' | 'sms' | 'phone' | 'internal'

export type MessageDirection = 'in' | 'out'

export interface UnifiedAddress {
  name?: string
  address: string // e-mail, numer telefonu, id użytkownika kanału
}

export interface UnifiedAttachment {
  filename: string
  contentType: string
  size: number
  /** Referencja do magazynu obiektowego (S3/MinIO), nie surowe bajty. */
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
  externalId?: string // id po stronie dostawcy (uid IMAP, wamid WhatsApp...)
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

/** Kontrakt konektora kanału. Implementuje go każdy konektor (mail, whatsapp...). */
export interface ChannelConnector {
  readonly type: ChannelType
  authStatus(accountRef: string): Promise<ConnectorAuthStatus>
  listConversations(accountRef: string, opts?: { limit?: number; offset?: number }): Promise<UnifiedConversation[]>
  listMessages(accountRef: string, conversationId: string, opts?: { limit?: number; offset?: number; search?: string }): Promise<{ total: number; messages: UnifiedMessage[] }>
  getMessage(accountRef: string, conversationId: string, messageId: string): Promise<UnifiedMessage>
  send(accountRef: string, draft: OutgoingDraft): Promise<SendResult>
  /** Webhook przychodzący (WhatsApp/Messenger) → znormalizowane wiadomości. */
  receiveWebhook?(payload: unknown): Promise<UnifiedMessage[]>
}
