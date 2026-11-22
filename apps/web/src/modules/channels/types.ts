// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy widoku modułu Skrzynka zunifikowana (kanały). Lustrzane wobec kontraktów
 * backendu (apps/api/src/modules/channels/types.ts + channel-accounts.service.ts).
 * Definiujemy je lokalnie (jak inne moduły frontu), by nie wiązać widoku z runtime
 * pakietu contracts — kształty MUSZĄ pozostać zgodne z odpowiedziami /api/channels.
 */

export type ChannelType = 'email' | 'whatsapp' | 'messenger' | 'sms' | 'phone' | 'internal'

export type MessageDirection = 'in' | 'out'

/** Typy kont kanałów komunikatorów obsługiwane przez CRUD (/api/channels/accounts). */
export type ChannelAccountType = 'whatsapp' | 'messenger' | 'sms'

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

// ---------- odpowiedzi API ----------

export interface ListConversationsResponse {
  conversations: UnifiedConversation[]
}

export interface ListMessagesResponse {
  total: number
  messages: UnifiedMessage[]
}

export interface SendResult {
  externalId?: string
  accepted: string[]
  rejected: string[]
}

/** Publiczna konfiguracja konta (bez sekretów — appSecret tylko jako flaga). */
export interface ChannelAccountPublicConfig {
  phoneNumberId?: string
  wabaId?: string
  pageId?: string
  graphVersion?: string
  senderId?: string
  appSecretSet: boolean
}

/** Widok konta kanału zwracany przez backend (BEZ tokenu). */
export interface ChannelAccountView {
  id: string
  type: ChannelAccountType
  label: string
  status: string
  config: ChannelAccountPublicConfig
  hasToken: boolean
  createdAt: string
  updatedAt: string
}

export interface ListAccountsResponse {
  accounts: ChannelAccountView[]
}

export interface TestConnectionResult {
  connected: boolean
  detail?: string
}

// ---------- wejście (formularze) ----------

export interface ChannelAccountConfigInput {
  phoneNumberId?: string
  wabaId?: string
  pageId?: string
  appSecret?: string
  graphVersion?: string
  senderId?: string
}

export interface ChannelAccountCreateInput {
  type: ChannelAccountType
  label?: string
  config: ChannelAccountConfigInput
  token: string
}

export interface ChannelAccountUpdateInput {
  label?: string
  config?: ChannelAccountConfigInput
  token?: string
}

export interface ConversationListParams {
  channel?: ChannelType
  limit?: number
  offset?: number
}
