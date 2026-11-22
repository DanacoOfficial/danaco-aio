// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu poczty.
 * - klucze zapytań (mailKeys) spójne i scoped per konto/folder,
 * - useInfiniteQuery dla listy (paginacja po offset/limit, audyt: "Załaduj więcej"),
 * - wszystkie queryFn przekazują { signal } do mailApi (AbortController — audyt K1),
 * - mutacje unieważniają odpowiednie zapytania.
 */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { mailApi } from './mailApi'
import type { MailMessageList, MailPrefs } from './types'

const PAGE_SIZE = 50

export const mailKeys = {
  all: ['mail'] as const,
  accounts: () => ['mail', 'accounts'] as const,
  presets: () => ['mail', 'presets'] as const,
  prefs: () => ['mail', 'prefs'] as const,
  folders: (accountId: string) => ['mail', accountId, 'folders'] as const,
  messages: (accountId: string, folder: string, search: string) =>
    ['mail', accountId, 'messages', folder, search] as const,
  message: (accountId: string, folder: string, uid: number) =>
    ['mail', accountId, 'message', folder, uid] as const,
}

export function useAccounts() {
  return useQuery({
    queryKey: mailKeys.accounts(),
    queryFn: ({ signal }) => mailApi.listAccounts(signal).then((r) => r.accounts),
    staleTime: 60_000,
  })
}

export function useFolders(accountId: string | null) {
  return useQuery({
    queryKey: accountId ? mailKeys.folders(accountId) : ['mail', 'folders', 'none'],
    queryFn: ({ signal }) => mailApi.folders(accountId as string, signal).then((r) => r.folders),
    enabled: !!accountId,
    staleTime: 30_000,
  })
}

/**
 * Lista wiadomości jako nieskończone zapytanie. Każda strona to MailMessageList;
 * następna strona istnieje, gdy offset+limit < total.
 */
export function useMessages(accountId: string | null, folder: string, search: string) {
  return useInfiniteQuery({
    queryKey: accountId
      ? mailKeys.messages(accountId, folder, search)
      : ['mail', 'messages', 'none'],
    enabled: !!accountId,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      mailApi.messages(
        accountId as string,
        { folder, limit: PAGE_SIZE, offset: pageParam, search: search || undefined },
        signal,
      ),
    getNextPageParam: (last: MailMessageList) => {
      const next = last.offset + last.limit
      return next < last.total ? next : undefined
    },
    staleTime: 10_000,
  })
}

export function useMessage(accountId: string | null, folder: string, uid: number | null) {
  return useQuery({
    queryKey: accountId && uid ? mailKeys.message(accountId, folder, uid) : ['mail', 'message', 'none'],
    queryFn: ({ signal }) =>
      mailApi.message(accountId as string, { folder, uid: uid as number, markSeen: true }, signal),
    enabled: !!accountId && !!uid,
    staleTime: 30_000,
  })
}

export function usePresets() {
  return useQuery({
    queryKey: mailKeys.presets(),
    queryFn: ({ signal }) => mailApi.presets(signal).then((r) => r.presets),
    staleTime: 5 * 60_000,
  })
}

export function usePrefs() {
  return useQuery({
    queryKey: mailKeys.prefs(),
    queryFn: ({ signal }) => mailApi.getPrefs(signal),
    staleTime: 5 * 60_000,
  })
}

export function useSavePrefs() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: MailPrefs) => mailApi.setPrefs(data),
    onSuccess: (_r, data) => {
      qc.setQueryData(mailKeys.prefs(), data)
    },
  })
}

/** Wspólny helper: unieważnij listę wiadomości i liczniki folderów po operacji. */
export function useInvalidateMailbox(accountId: string | null) {
  const qc = useQueryClient()
  return () => {
    if (!accountId) return
    void qc.invalidateQueries({ queryKey: ['mail', accountId, 'messages'] })
    void qc.invalidateQueries({ queryKey: mailKeys.folders(accountId) })
  }
}
