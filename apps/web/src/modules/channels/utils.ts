// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Pomocnicze funkcje prezentacji modułu kanałów: etykiety/ikony kanałów,
 * formatowanie dat, inicjały rozmówcy. Bez zależności zewnętrznych.
 */
import type { ChannelType, UnifiedAddress } from './types'

/** Czytelna nazwa kanału (PL) — do badge i nagłówków. */
export function channelLabel(channel: ChannelType): string {
  switch (channel) {
    case 'email':
      return 'E-mail'
    case 'whatsapp':
      return 'WhatsApp'
    case 'messenger':
      return 'Messenger'
    case 'sms':
      return 'SMS'
    case 'phone':
      return 'Telefon'
    case 'internal':
      return 'Wewnętrzny'
    default:
      return channel
  }
}

/** Krótki symbol kanału do badge (znak/emoji, neutralny). */
export function channelGlyph(channel: ChannelType): string {
  switch (channel) {
    case 'email':
      return '✉'
    case 'whatsapp':
      return '🟢'
    case 'messenger':
      return '💬'
    case 'sms':
      return '📱'
    case 'phone':
      return '📞'
    default:
      return '•'
  }
}

/** Nazwa do wyświetlenia z adresu (name lub address). */
export function addressLabel(a: UnifiedAddress | undefined): string {
  if (!a) return 'Nieznany'
  return a.name?.trim() || a.address || 'Nieznany'
}

/** Inicjały (max 2 znaki) z nazwy/adresu — do awatara. */
export function initials(a: UnifiedAddress | undefined): string {
  const label = addressLabel(a)
  const parts = label.split(/[\s@.]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

/** Tytuł konwersacji: subject albo lista rozmówców. */
export function conversationTitle(subject: string | undefined, participants: UnifiedAddress[]): string {
  if (subject?.trim()) return subject.trim()
  if (participants.length > 0) return participants.map(addressLabel).join(', ')
  return 'Bez tematu'
}

const dayMs = 86_400_000

/** Względny, krótki znacznik czasu (PL) do listy konwersacji. */
export function relativeTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  if (diff < 60_000) return 'teraz'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min`
  // ten sam dzień: godzina
  if (now.toDateString() === d.toDateString()) {
    return d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
  }
  if (diff < 7 * dayMs) {
    return d.toLocaleDateString('pl-PL', { weekday: 'short' })
  }
  return d.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' })
}

/** Pełny znacznik czasu (PL) do dymków wiadomości. */
export function fullTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Status konta -> czytelny opis PL. */
export function accountStatusLabel(status: string): string {
  switch (status) {
    case 'connected':
      return 'Połączono'
    case 'error':
      return 'Błąd połączenia'
    case 'disconnected':
      return 'Nie połączono'
    default:
      return status
  }
}

/** Typ konta -> czytelna nazwa PL. */
export function accountTypeLabel(type: string): string {
  switch (type) {
    case 'whatsapp':
      return 'WhatsApp'
    case 'messenger':
      return 'Messenger'
    case 'sms':
      return 'SMS'
    default:
      return type
  }
}
