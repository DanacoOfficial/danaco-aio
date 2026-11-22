// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API kanałów (/api/channels/*). Używa cienkiego klienta
 * src/lib/api.ts (credentials include, typowane błędy ApiClientError). Każde
 * wywołanie przyjmuje opcjonalny AbortSignal (anulowanie zapytań w locie przy
 * zmianie filtra / odmontowaniu — analogicznie do modułów mail/contacts).
 *
 * Trasy backendu:
 *   GET    /api/channels                          -> lista zarejestrowanych kanałów
 *   GET    /api/channels/conversations            -> konwersacje (filtr ?channel)
 *   GET    /api/channels/:id/messages             -> wiadomości konwersacji
 *   POST   /api/channels/:id/send                 -> wysyłka odpowiedzi
 *   GET    /api/channels/accounts                 -> konta kanałów (filtr ?type)
 *   POST   /api/channels/accounts                 -> utworzenie konta
 *   PUT    /api/channels/accounts/:id             -> aktualizacja konta
 *   DELETE /api/channels/accounts/:id             -> usunięcie konta
 *   POST   /api/channels/accounts/:id/test        -> test połączenia (Meta Graph)
 */
import { api } from '../../lib/api'
import type {
  ChannelAccountCreateInput,
  ChannelAccountType,
  ChannelAccountUpdateInput,
  ChannelAccountView,
  ConversationListParams,
  ListAccountsResponse,
  ListConversationsResponse,
  ListMessagesResponse,
  SendResult,
  TestConnectionResult,
} from './types'

function convQuery(params: ConversationListParams): string {
  const q = new URLSearchParams()
  if (params.channel) q.set('channel', params.channel)
  if (params.limit != null) q.set('limit', String(params.limit))
  if (params.offset != null) q.set('offset', String(params.offset))
  const s = q.toString()
  return s ? `?${s}` : ''
}

function msgQuery(params: { limit?: number; offset?: number; search?: string }): string {
  const q = new URLSearchParams()
  if (params.limit != null) q.set('limit', String(params.limit))
  if (params.offset != null) q.set('offset', String(params.offset))
  if (params.search) q.set('search', params.search)
  const s = q.toString()
  return s ? `?${s}` : ''
}

export interface SendPayload {
  accountRef: string
  to: { name?: string; address: string }[]
  subject?: string
  bodyText?: string
}

export const channelsApi = {
  // ---------- skrzynka zunifikowana ----------
  listChannels: (signal?: AbortSignal) =>
    api.get<{ channels: string[] }>('/channels', signal),

  listConversations: (params: ConversationListParams, signal?: AbortSignal) =>
    api.get<ListConversationsResponse>(`/channels/conversations${convQuery(params)}`, signal),

  listMessages: (
    conversationId: string,
    params: { limit?: number; offset?: number; search?: string },
    signal?: AbortSignal,
  ) =>
    api.get<ListMessagesResponse>(
      `/channels/${encodeURIComponent(conversationId)}/messages${msgQuery(params)}`,
      signal,
    ),

  send: (conversationId: string, payload: SendPayload, signal?: AbortSignal) =>
    api.post<SendResult>(`/channels/${encodeURIComponent(conversationId)}/send`, payload, signal),

  // ---------- konta kanałów (komunikatory) ----------
  listAccounts: (type?: ChannelAccountType, signal?: AbortSignal) =>
    api.get<ListAccountsResponse>(`/channels/accounts${type ? `?type=${type}` : ''}`, signal),

  createAccount: (input: ChannelAccountCreateInput, signal?: AbortSignal) =>
    api.post<ChannelAccountView>('/channels/accounts', input, signal),

  updateAccount: (id: string, input: ChannelAccountUpdateInput, signal?: AbortSignal) =>
    api.put<ChannelAccountView>(`/channels/accounts/${encodeURIComponent(id)}`, input, signal),

  deleteAccount: (id: string, signal?: AbortSignal) =>
    api.del<{ deleted: true }>(`/channels/accounts/${encodeURIComponent(id)}`, signal),

  testAccount: (id: string, signal?: AbortSignal) =>
    api.post<TestConnectionResult>(`/channels/accounts/${encodeURIComponent(id)}/test`, undefined, signal),
}
