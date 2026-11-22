// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ConversationList — kolumna 1 skrzynki zunifikowanej: filtr kanałów + lista
 * konwersacji ze wszystkich kanałów (email/whatsapp/messenger…) z badge kanału,
 * tematem/rozmówcami, znacznikiem czasu i licznikiem nieprzeczytanych.
 *
 * Dostępność: filtry to <button role tablist>, pozycje listy to <button>
 * z aria-current; focus-visible; teksty PL.
 */
import type { ChannelType, UnifiedConversation } from './types'
import { channelGlyph, channelLabel, conversationTitle, initials, relativeTime } from './utils'
import { Icon } from '../../lib/Icon'

/** Kanały dostępne w filtrze (kolejność = priorytet UI). */
const FILTERS: { value: ChannelType | ''; label: string }[] = [
  { value: '', label: 'Wszystkie' },
  { value: 'email', label: 'E-mail' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'messenger', label: 'Messenger' },
  { value: 'sms', label: 'SMS' },
]

interface Props {
  conversations: UnifiedConversation[]
  loading: boolean
  error: boolean
  activeFilter: ChannelType | ''
  onFilterChange: (f: ChannelType | '') => void
  activeId: string | null
  onOpen: (id: string) => void
  onManageAccounts: () => void
}

export function ConversationList(props: Props) {
  const { conversations, loading, error, activeFilter, onFilterChange, activeId, onOpen, onManageAccounts } =
    props

  return (
    <div className="ch-list">
      <div className="ch-list__head">
        <h2 className="ch-list__title">Skrzynka zunifikowana</h2>
        <button type="button" className="btn btn--ghost ch-accounts-btn" onClick={onManageAccounts}>
          <Icon name="settings" size={15} /> Konta kanałów
        </button>
      </div>

      <div className="ch-filters" role="tablist" aria-label="Filtr kanałów">
        {FILTERS.map((f) => {
          const selected = activeFilter === f.value
          return (
            <button
              key={f.value || 'all'}
              type="button"
              role="tab"
              aria-selected={selected}
              className="ch-filter-chip"
              onClick={() => onFilterChange(f.value)}
            >
              {f.value ? <span aria-hidden="true">{channelGlyph(f.value)} </span> : null}
              {f.label}
            </button>
          )
        })}
      </div>

      {loading && conversations.length === 0 ? (
        <div role="status" aria-busy="true" aria-label="Wczytywanie konwersacji">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="skeleton"
              style={{ height: 56, margin: 'var(--space-2) var(--space-3)', borderRadius: 'var(--radius-md)' }}
            />
          ))}
        </div>
      ) : error ? (
        <p className="ch-status ch-status--error" role="alert">
          Nie udało się wczytać konwersacji.
        </p>
      ) : conversations.length === 0 ? (
        <p className="ch-status">Brak konwersacji w tym widoku.</p>
      ) : (
        <ul className="ch-items">
          {conversations.map((c) => {
            const title = conversationTitle(c.subject, c.participants)
            const firstParticipant = c.participants[0]
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className="ch-item"
                  aria-current={activeId === c.id}
                  onClick={() => onOpen(c.id)}
                >
                  <span className="ch-avatar" aria-hidden="true">
                    {initials(firstParticipant)}
                  </span>
                  <span className="ch-item__main">
                    <span className="ch-item__topline">
                      <span className="ch-item__name">{title}</span>
                      <span className="ch-item__time">{relativeTime(c.lastMessageAt)}</span>
                    </span>
                    <span className="ch-item__subline">
                      <span className={`ch-badge ch-badge--${c.channel}`}>
                        <span aria-hidden="true">{channelGlyph(c.channel)}</span> {channelLabel(c.channel)}
                      </span>
                      {c.unread > 0 && (
                        <span className="ch-unread" aria-label={`Nieprzeczytane: ${c.unread}`}>
                          {c.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
