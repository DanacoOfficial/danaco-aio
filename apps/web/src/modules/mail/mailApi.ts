// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API poczty (/api/mail/*). Używa cienkiego klienta
 * src/lib/api.ts (credentials include, typowane błędy ApiClientError).
 * Każde wywołanie przyjmuje opcjonalny AbortSignal (audyt K1 — anulowanie
 * zapytań w locie przy zmianie widoku / odmontowaniu).
 */
import { api } from '../../lib/api'
import type {
  AccountFormData,
  AccountTestResult,
  MailAccount,
  MailFolder,
  MailMessage,
  MailMessageList,
  MailPrefs,
  ProviderPreset,
  SendPayload,
} from './types'

const enc = encodeURIComponent

export const mailApi = {
  // ---------- presety ----------
  presets: (signal?: AbortSignal) =>
    api.get<{ presets: ProviderPreset[] }>('/mail/presets', signal),
  presetFor: (email: string, signal?: AbortSignal) =>
    api.get<{ preset: ProviderPreset | null }>(`/mail/preset?email=${enc(email)}`, signal),

  // ---------- konta ----------
  listAccounts: (signal?: AbortSignal) =>
    api.get<{ accounts: MailAccount[] }>('/mail/accounts', signal),
  createAccount: (data: AccountFormData, signal?: AbortSignal) =>
    api.post<{ ok: true; account: MailAccount }>('/mail/accounts', data, signal),
  updateAccount: (accountId: string, data: Partial<AccountFormData>, signal?: AbortSignal) =>
    api.put<{ ok: true; account: MailAccount }>(`/mail/accounts/${enc(accountId)}`, data, signal),
  deleteAccount: (accountId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/mail/accounts/${enc(accountId)}`, signal),
  testAdHoc: (data: Partial<AccountFormData>, signal?: AbortSignal) =>
    api.post<AccountTestResult>('/mail/accounts-test', data, signal),
  testAccount: (accountId: string, signal?: AbortSignal) =>
    api.post<AccountTestResult>(`/mail/accounts/${enc(accountId)}/test`, undefined, signal),

  // ---------- odczyt skrzynki ----------
  folders: (accountId: string, signal?: AbortSignal) =>
    api.get<{ folders: MailFolder[] }>(`/mail/${enc(accountId)}/folders`, signal),
  messages: (
    accountId: string,
    params: { folder: string; limit: number; offset: number; search?: string },
    signal?: AbortSignal,
  ) => {
    const q = new URLSearchParams({
      folder: params.folder,
      limit: String(params.limit),
      offset: String(params.offset),
    })
    if (params.search) q.set('search', params.search)
    return api.get<MailMessageList>(`/mail/${enc(accountId)}/messages?${q.toString()}`, signal)
  },
  message: (
    accountId: string,
    params: { folder: string; uid: number; markSeen?: boolean },
    signal?: AbortSignal,
  ) => {
    const q = new URLSearchParams({
      folder: params.folder,
      uid: String(params.uid),
      markSeen: String(params.markSeen ?? true),
    })
    return api.get<MailMessage>(`/mail/${enc(accountId)}/message?${q.toString()}`, signal)
  },

  /** URL do pobrania załącznika (otwierany bezpośrednio przez przeglądarkę). */
  attachmentUrl: (accountId: string, folder: string, uid: number, index: number) => {
    const q = new URLSearchParams({ folder, uid: String(uid), index: String(index) })
    return `/api/mail/${enc(accountId)}/attachment?${q.toString()}`
  },

  // ---------- operacje na wiadomościach ----------
  setFlag: (
    accountId: string,
    body: { folder: string; uid: number; flag: string; value: boolean },
    signal?: AbortSignal,
  ) => api.post<{ ok: true }>(`/mail/${enc(accountId)}/flag`, body, signal),
  move: (accountId: string, body: { folder: string; uid: number; dest: string }, signal?: AbortSignal) =>
    api.post<{ moved: boolean; to: string }>(`/mail/${enc(accountId)}/move`, body, signal),
  remove: (accountId: string, body: { folder: string; uid: number }, signal?: AbortSignal) =>
    api.post<{ moved?: boolean; deleted?: boolean; to?: string }>(`/mail/${enc(accountId)}/delete`, body, signal),

  // ---------- operacje masowe (audyt K2) ----------
  bulkFlag: (
    accountId: string,
    body: { folder: string; uids: number[]; flag: string; value: boolean },
    signal?: AbortSignal,
  ) => api.post<{ ok: true }>(`/mail/${enc(accountId)}/bulk/flag`, body, signal),
  bulkMove: (accountId: string, body: { folder: string; uids: number[]; dest: string }, signal?: AbortSignal) =>
    api.post<{ ok: true; to: string }>(`/mail/${enc(accountId)}/bulk/move`, body, signal),
  bulkDelete: (accountId: string, body: { folder: string; uids: number[] }, signal?: AbortSignal) =>
    api.post<{ moved?: boolean; deleted?: boolean; to?: string }>(`/mail/${enc(accountId)}/bulk/delete`, body, signal),

  // ---------- wysyłka / szkice ----------
  send: (accountId: string, payload: SendPayload, signal?: AbortSignal) =>
    api.post<{ ok?: boolean; messageId?: string }>(`/mail/${enc(accountId)}/send`, payload, signal),
  draft: (accountId: string, payload: Partial<SendPayload>, signal?: AbortSignal) =>
    api.post<{ ok: true }>(`/mail/${enc(accountId)}/draft`, payload, signal),
  /** Planuje wysyłkę na przyszłość (backend: ScheduledMailController /api/mail/scheduled). */
  schedule: (accountId: string, sendAt: string, message: SendPayload, signal?: AbortSignal) =>
    api.post<{ id: string; sendAt: string; status: string }>(
      '/mail/scheduled',
      { accountId, sendAt, message },
      signal,
    ),

  // ---------- foldery (zarządzanie) ----------
  createFolder: (accountId: string, path: string, signal?: AbortSignal) =>
    api.post<{ ok: true; path: string }>(`/mail/${enc(accountId)}/folders`, { path }, signal),
  markFolderSeen: (accountId: string, folder: string, signal?: AbortSignal) =>
    api.post<{ ok: true }>(`/mail/${enc(accountId)}/folder/seen-all`, { folder }, signal),

  // ---------- preferencje ----------
  getPrefs: (signal?: AbortSignal) => api.get<MailPrefs>('/mail/prefs', signal),
  setPrefs: (data: MailPrefs, signal?: AbortSignal) => api.put<{ ok: true }>('/mail/prefs', data, signal),
}
