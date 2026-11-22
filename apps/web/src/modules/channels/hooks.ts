// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu Skrzynka zunifikowana (kanały).
 * - klucze zapytań (channelKeys) spójne i scopowane per filtr,
 * - wszystkie queryFn przekazują { signal } do channelsApi (AbortController),
 * - mutacje unieważniają właściwe zakresy (konwersacje/wiadomości/konta).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { channelsApi, type SendPayload } from './channelsApi'
import type {
  ChannelAccountCreateInput,
  ChannelAccountType,
  ChannelAccountUpdateInput,
  ChannelType,
} from './types'

export const channelKeys = {
  all: ['channels'] as const,
  conversations: (channel: string) => ['channels', 'conversations', channel] as const,
  messages: (conversationId: string, search: string) =>
    ['channels', 'messages', conversationId, search] as const,
  accounts: (type: string) => ['channels', 'accounts', type] as const,
}

/**
 * Lista konwersacji wszystkich kanałów (opcjonalny filtr po kanale).
 * Zmiana filtra zmienia klucz — React Query anuluje poprzednie zapytanie (signal).
 */
export function useConversations(channel: ChannelType | '') {
  return useQuery({
    queryKey: channelKeys.conversations(channel || 'all'),
    queryFn: ({ signal }) =>
      channelsApi
        .listConversations({ channel: channel || undefined, limit: 200, offset: 0 }, signal)
        .then((r) => r.conversations),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })
}

/** Wiadomości wybranej konwersacji (z opcjonalnym wyszukiwaniem w treści). */
export function useMessages(conversationId: string | null, search: string) {
  return useQuery({
    queryKey: conversationId
      ? channelKeys.messages(conversationId, search)
      : ['channels', 'messages', 'none', ''],
    queryFn: ({ signal }) =>
      channelsApi.listMessages(
        conversationId as string,
        { limit: 200, offset: 0, search: search || undefined },
        signal,
      ),
    enabled: !!conversationId,
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  })
}

/** Wysyłka odpowiedzi w konwersacji; po sukcesie odświeża wątek i listę. */
export function useSendReply(conversationId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: SendPayload) =>
      channelsApi.send(conversationId as string, payload),
    onSuccess: () => {
      if (conversationId) {
        void qc.invalidateQueries({ queryKey: ['channels', 'messages', conversationId] })
      }
      void qc.invalidateQueries({ queryKey: ['channels', 'conversations'] })
    },
  })
}

// ---------- konta kanałów ----------

export function useAccounts(type: ChannelAccountType | '') {
  return useQuery({
    queryKey: channelKeys.accounts(type || 'all'),
    queryFn: ({ signal }) =>
      channelsApi.listAccounts(type || undefined, signal).then((r) => r.accounts),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })
}

function useInvalidateAccounts() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['channels', 'accounts'] })
}

export function useCreateAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (input: ChannelAccountCreateInput) => channelsApi.createAccount(input),
    onSuccess: invalidate,
  })
}

export function useUpdateAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (vars: { id: string; input: ChannelAccountUpdateInput }) =>
      channelsApi.updateAccount(vars.id, vars.input),
    onSuccess: invalidate,
  })
}

export function useDeleteAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (id: string) => channelsApi.deleteAccount(id),
    onSuccess: invalidate,
  })
}

export function useTestAccount() {
  const invalidate = useInvalidateAccounts()
  return useMutation({
    mutationFn: (id: string) => channelsApi.testAccount(id),
    onSuccess: invalidate,
  })
}
