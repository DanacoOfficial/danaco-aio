// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Drobne narzędzia modułu poczty: formatowanie dat/rozmiarów, etykiety folderów,
 * składanie nagłówków odpowiedzi i przygotowanie treści Reply/Forward.
 */
import type { MailAddr, MailFolder, MailMessage } from './types'

/** Formatuje datę wiadomości w sposób zwięzły (dziś -> godzina, inaczej -> data). */
export function formatMailDate(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) {
    return d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  }
  const sameYear = d.getFullYear() === now.getFullYear()
  return d.toLocaleDateString('pl-PL', {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

/** Pełna data i godzina (do panelu czytania). */
export function formatMailDateFull(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('pl-PL', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Czytelny rozmiar w bajtach. */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let v = bytes
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`
}

/** Czytelna etykieta adresata. */
export function addrLabel(a: MailAddr): string {
  return a.name ? `${a.name} <${a.address}>` : a.address
}

/** Lista adresatów jako tekst rozdzielony przecinkami. */
export function addrListText(list: MailAddr[]): string {
  return list.map(addrLabel).join(', ')
}

/** Specjalne ikony/nazwy folderów po polsku (gdy serwer nie poda etykiety). */
const SPECIAL_LABELS: Record<string, string> = {
  '\\Inbox': 'Odebrane',
  '\\Sent': 'Wysłane',
  '\\Drafts': 'Wersje robocze',
  '\\Trash': 'Kosz',
  '\\Junk': 'Spam',
  '\\Archive': 'Archiwum',
}

const NAME_LABELS: Record<string, string> = {
  inbox: 'Odebrane',
  sent: 'Wysłane',
  drafts: 'Wersje robocze',
  trash: 'Kosz',
  junk: 'Spam',
  spam: 'Spam',
  archive: 'Archiwum',
}

export function folderLabel(f: MailFolder): string {
  if (f.specialUse && SPECIAL_LABELS[f.specialUse]) return SPECIAL_LABELS[f.specialUse]
  const lower = f.name.toLowerCase()
  if (NAME_LABELS[lower]) return NAME_LABELS[lower]
  return f.name
}

const SPECIAL_GLYPH: Record<string, string> = {
  '\\Inbox': '📥',
  '\\Sent': '📤',
  '\\Drafts': '📝',
  '\\Trash': '🗑',
  '\\Junk': '⚠',
  '\\Archive': '📦',
}

export function folderGlyph(f: MailFolder): string {
  if (f.specialUse && SPECIAL_GLYPH[f.specialUse]) return SPECIAL_GLYPH[f.specialUse]
  const lower = f.name.toLowerCase()
  if (lower === 'inbox') return '📥'
  if (lower === 'sent') return '📤'
  if (lower.includes('draft') || lower.includes('robocz')) return '📝'
  if (lower === 'trash' || lower.includes('kosz')) return '🗑'
  if (lower === 'spam' || lower === 'junk') return '⚠'
  if (lower.includes('archi')) return '📦'
  return '📁'
}

/** Znajduje ścieżkę folderu o danym specialUse (np. \\Trash, \\Junk, \\Archive). */
export function findSpecialFolder(folders: MailFolder[], use: string): MailFolder | undefined {
  return folders.find((f) => f.specialUse === use)
}

/** Prefiks tematu dla odpowiedzi/przekazania (bez dublowania). */
function prefixSubject(subject: string, prefix: 'Re' | 'Fwd'): string {
  const s = subject || '(bez tematu)'
  const re = new RegExp(`^${prefix}:`, 'i')
  return re.test(s.trim()) ? s : `${prefix}: ${s}`
}

/** Escapuje tekst do bezpiecznego osadzenia w HTML (cytat). */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Buduje cytowaną treść (HTML) na podstawie oryginalnej wiadomości. */
function buildQuote(msg: MailMessage): string {
  const fromText = msg.from.map(addrLabel).join(', ')
  const when = formatMailDateFull(msg.date)
  const header = escapeHtml(`Dnia ${when} ${fromText} napisał(a):`)
  const body = msg.html
    ? msg.html
    : `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(msg.text || '')}</pre>`
  return `<br><br><div style="border-left:3px solid #fdd000;padding-left:12px;color:#4b5b50">${header}<br>${body}</div>`
}

/** Składa adresatów odpowiedzi-do-wszystkich (bez własnego adresu). */
export function replyAllRecipients(
  msg: MailMessage,
  selfEmail: string,
): { to: string[]; cc: string[] } {
  const self = selfEmail.toLowerCase()
  const dedup = (arr: MailAddr[]) =>
    Array.from(new Set(arr.map((a) => a.address).filter((e) => e && e.toLowerCase() !== self)))
  const to = dedup(msg.from)
  const cc = dedup([...msg.to, ...msg.cc]).filter((e) => !to.includes(e))
  return { to, cc }
}

/** Przygotowuje pola edytora dla Reply / Reply-all / Forward. */
export function buildComposeFromMessage(
  mode: 'reply' | 'replyAll' | 'forward',
  msg: MailMessage,
  selfEmail: string,
): { to: string[]; cc: string[]; subject: string; bodyHtml: string; inReplyTo?: string; references: string[] } {
  const references = [...(msg.references || []), msg.messageId || ''].filter(Boolean)
  if (mode === 'forward') {
    const fwdHeader =
      `<br><br>---------- Wiadomość przekazana ----------<br>` +
      `Od: ${escapeHtml(msg.from.map(addrLabel).join(', '))}<br>` +
      `Data: ${escapeHtml(formatMailDateFull(msg.date))}<br>` +
      `Temat: ${escapeHtml(msg.subject)}<br>` +
      `Do: ${escapeHtml(msg.to.map(addrLabel).join(', '))}<br><br>` +
      (msg.html || `<pre style="white-space:pre-wrap;font-family:inherit">${escapeHtml(msg.text || '')}</pre>`)
    return {
      to: [],
      cc: [],
      subject: prefixSubject(msg.subject, 'Fwd'),
      bodyHtml: fwdHeader,
      references,
    }
  }
  const recips =
    mode === 'replyAll'
      ? replyAllRecipients(msg, selfEmail)
      : { to: msg.from.map((a) => a.address).filter(Boolean), cc: [] }
  return {
    to: recips.to,
    cc: recips.cc,
    subject: prefixSubject(msg.subject, 'Re'),
    bodyHtml: buildQuote(msg),
    inReplyTo: msg.messageId || undefined,
    references,
  }
}

/** Parsuje listę adresów z pola tekstowego (przecinki/średniki/spacje). */
export function parseAddressList(raw: string): string[] {
  return raw
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Czy ciąg wygląda na poprawny adres e-mail. */
export function isEmail(s: string): boolean {
  return EMAIL_RE.test(s)
}
