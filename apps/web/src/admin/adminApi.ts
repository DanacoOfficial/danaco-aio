// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API dla panelu admina ("Centrum łączności").
 * Reużywa cienkiego klienta src/lib/api.ts (credentials:'include', typowane
 * błędy ApiClientError). NIE dubluje klienta. Każde wywołanie przyjmuje
 * opcjonalny AbortSignal.
 *
 * Endpointy backendu wykorzystywane przez panel:
 *   Profil/bezpieczeństwo:
 *     POST   /api/auth/pin                          { pin }
 *     DELETE /api/auth/pin
 *     GET    /api/auth/webauthn/credentials         -> { credentials }
 *     POST   /api/auth/webauthn/register/options    -> PublicKeyCredentialCreationOptionsJSON
 *     POST   /api/auth/webauthn/register/verify     { credential, deviceName } -> { ok }
 *     POST   /api/auth/logout
 *   Konta e-mail (/api/mail):
 *     GET/POST/PUT/DELETE /api/mail/accounts[...]   + /api/mail/accounts-test, /api/mail/preset
 *   Kanały (/api/channels/accounts)
 *   Wtyczki (/api/plugins)
 */
import { api } from '../lib/api'
import type { PasskeyCreationOptions } from './webauthnRegister'

// ---- typy współdzielone z modułami operacyjnymi (lustrzane, lokalne) ----

/** Publiczny widok konta pocztowego (BEZ sekretu). */
export interface MailAccount {
  id: string
  label: string
  email: string
  fromName: string
  replyTo: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStarttls: boolean
  username: string
  color: string
  sortOrder: number
}

export interface MailAccountFormData {
  label?: string
  email: string
  fromName?: string
  replyTo?: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStarttls: boolean
  username: string
  password?: string
  color?: string
}

export interface MailProviderPreset {
  id: string
  name: string
  domains: string[]
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStarttls: boolean
}

export interface MailAccountTestResult {
  imap?: { ok: boolean; error?: string }
  smtp?: { ok: boolean; error?: string }
}

export type ChannelAccountType = 'whatsapp' | 'messenger' | 'sms'

export interface ChannelAccountPublicConfig {
  phoneNumberId?: string
  wabaId?: string
  pageId?: string
  graphVersion?: string
  senderId?: string
  appSecretSet: boolean
}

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

export interface ChannelTestResult {
  connected: boolean
  detail?: string
}

/** Widok wtyczki (zgodny z /api/plugins). manifest trzymamy luźno typowany. */
export interface PluginManifestLike {
  id?: string
  name?: string
  version?: string
  description?: string
  publisher?: string
  [key: string]: unknown
}

export interface PluginView {
  id: string
  manifest: PluginManifestLike
  installed: boolean
  state: string
  grantedCapabilities: string[]
}

export interface WebauthnCredentialView {
  id: string
  deviceName: string
  createdAt: string
}

const enc = encodeURIComponent

export const adminApi = {
  // ---------- profil / bezpieczeństwo ----------
  setPin: (pin: string, signal?: AbortSignal) =>
    api.post<{ ok: true }>('/auth/pin', { pin }, signal),
  removePin: (signal?: AbortSignal) => api.del<{ ok: true }>('/auth/pin', signal),

  listPasskeys: (signal?: AbortSignal) =>
    api.get<{ credentials: WebauthnCredentialView[] }>('/auth/webauthn/credentials', signal),
  passkeyRegisterOptions: (signal?: AbortSignal) =>
    api.post<PasskeyCreationOptions>('/auth/webauthn/register/options', undefined, signal),
  passkeyRegisterVerify: (credential: unknown, deviceName: string, signal?: AbortSignal) =>
    api.post<{ ok: true }>('/auth/webauthn/register/verify', { credential, deviceName }, signal),

  logout: (signal?: AbortSignal) => api.post<unknown>('/auth/logout', undefined, signal),

  // ---------- konta e-mail ----------
  listMailAccounts: (signal?: AbortSignal) =>
    api.get<{ accounts: MailAccount[] }>('/mail/accounts', signal),
  mailPresetFor: (email: string, signal?: AbortSignal) =>
    api.get<{ preset: MailProviderPreset | null }>(`/mail/preset?email=${enc(email)}`, signal),
  createMailAccount: (data: MailAccountFormData, signal?: AbortSignal) =>
    api.post<{ ok: true; account: MailAccount }>('/mail/accounts', data, signal),
  updateMailAccount: (id: string, data: Partial<MailAccountFormData>, signal?: AbortSignal) =>
    api.put<{ ok: true; account: MailAccount }>(`/mail/accounts/${enc(id)}`, data, signal),
  deleteMailAccount: (id: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/mail/accounts/${enc(id)}`, signal),
  testMailAdHoc: (data: Partial<MailAccountFormData>, signal?: AbortSignal) =>
    api.post<MailAccountTestResult>('/mail/accounts-test', data, signal),

  // ---------- kanały (komunikatory) ----------
  listChannelAccounts: (type?: ChannelAccountType, signal?: AbortSignal) =>
    api.get<{ accounts: ChannelAccountView[] }>(
      `/channels/accounts${type ? `?type=${type}` : ''}`,
      signal,
    ),
  createChannelAccount: (input: ChannelAccountCreateInput, signal?: AbortSignal) =>
    api.post<ChannelAccountView>('/channels/accounts', input, signal),
  updateChannelAccount: (id: string, input: ChannelAccountUpdateInput, signal?: AbortSignal) =>
    api.put<ChannelAccountView>(`/channels/accounts/${enc(id)}`, input, signal),
  deleteChannelAccount: (id: string, signal?: AbortSignal) =>
    api.del<{ deleted: true }>(`/channels/accounts/${enc(id)}`, signal),
  testChannelAccount: (id: string, signal?: AbortSignal) =>
    api.post<ChannelTestResult>(`/channels/accounts/${enc(id)}/test`, undefined, signal),

  // ---------- wtyczki / integracje ----------
  listPlugins: (signal?: AbortSignal) =>
    api.get<{ plugins: PluginView[] }>('/plugins', signal),
  installPlugin: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${enc(id)}/install`, undefined, signal),
  enablePlugin: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${enc(id)}/enable`, undefined, signal),
  disablePlugin: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${enc(id)}/disable`, undefined, signal),
}
