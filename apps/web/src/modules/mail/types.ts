// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy modułu poczty (front). Odwzorowują kontrakty z backendu
 * (apps/api/src/modules/mail). Trzymamy je lokalnie w module, bo nie są
 * częścią pakietu @danaco-aio/contracts.
 */

/** Adres w kopercie/treści wiadomości. */
export interface MailAddr {
  name: string
  address: string
}

/** Publiczny widok konta pocztowego (BEZ sekretu) — zwracany przez /api/mail/accounts. */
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

/** Folder IMAP. */
export interface MailFolder {
  path: string
  name: string
  delimiter: string
  specialUse: string | null
  subscribed: boolean
  messages: number | null
  unseen: number | null
}

/** Pozycja na liście wiadomości (koperta). */
export interface MailEnvelope {
  uid: number
  subject: string
  from: MailAddr[]
  fromText: string
  to: MailAddr[]
  date: string | null
  flags: string[]
  seen: boolean
  flagged: boolean
  answered: boolean
  draft: boolean
  size: number
  hasAttachments: boolean
}

/** Strona listy wiadomości (paginacja po UID). */
export interface MailMessageList {
  total: number
  offset: number
  limit: number
  messages: MailEnvelope[]
}

/** Załącznik wiadomości (metadane). */
export interface MailAttachmentMeta {
  index: number
  filename: string
  contentType: string
  size: number
  cid: string | null
  inline: boolean
}

/** Pełna treść wiadomości. */
export interface MailMessage {
  uid: number
  subject: string
  from: MailAddr[]
  to: MailAddr[]
  cc: MailAddr[]
  date: string | null
  messageId: string | null
  inReplyTo: string | null
  references: string[]
  html: string | null
  text: string | null
  flags: string[]
  attachments: MailAttachmentMeta[]
}

/** Preset dostawcy poczty. */
export interface ProviderPreset {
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

/** Wynik testu połączenia konta. */
export interface AccountTestResult {
  imap?: { ok: boolean; error?: string }
  smtp?: { ok: boolean; error?: string }
}

/** Dane konta wysyłane do API (tworzenie/edycja). */
export interface AccountFormData {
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

/** Ładunek wysyłki/szkicu. */
export interface SendPayload {
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  html?: string
  text?: string
  inReplyTo?: string
  references?: string[]
  replyTo?: string
  attachments?: { filename: string; contentBase64: string; contentType?: string }[]
  priority?: 'high' | 'normal' | 'low'
  readReceipt?: boolean
}

/** Preferencje modułu poczty (przechowywane przez /api/mail/prefs). */
export interface MailPrefs {
  lastAccountId?: string
  lastFolder?: string
  density?: 'comfortable' | 'compact'
  [key: string]: unknown
}

/** Tryb edytora wiadomości. */
export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward'

/** Wstępne dane do otwarcia edytora. */
export interface ComposeSeed {
  mode: ComposeMode
  to?: string[]
  cc?: string[]
  subject?: string
  bodyHtml?: string
  inReplyTo?: string
  references?: string[]
}
