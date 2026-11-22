// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ContactList — lewa kolumna modułu Kontakty: pasek wyszukiwania, filtr po tagach
 * (chipy przełączane), lista kontaktów z awatarem-inicjałami. Dane są przekazane
 * z ContactsApp (już pobrane przez React Query). Komponent prezentacyjny.
 *
 * Dostępność: pole szukania ma label (aria-label), chipy tagów jako <button>
 * z aria-pressed, pozycje listy jako <button> z aria-current.
 */
import type { ContactDto } from './types'

interface Props {
  contacts: ContactDto[]
  total: number
  loading: boolean
  error: boolean
  search: string
  onSearchChange: (v: string) => void
  tags: string[]
  activeTag: string
  onToggleTag: (tag: string) => void
  activeId: string | null
  onOpen: (id: string) => void
  onNew: () => void
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2)
  return (parts[0][0] ?? '') + (parts[parts.length - 1][0] ?? '')
}

function subtitle(c: ContactDto): string {
  if (c.org && c.title) return `${c.title}, ${c.org}`
  if (c.org) return c.org
  if (c.title) return c.title
  if (c.emails.length > 0) return c.emails[0]
  if (c.phones.length > 0) return c.phones[0]
  return ''
}

export function ContactList({
  contacts,
  total,
  loading,
  error,
  search,
  onSearchChange,
  tags,
  activeTag,
  onToggleTag,
  activeId,
  onOpen,
  onNew,
}: Props) {
  return (
    <section className="ct-list" aria-label="Lista kontaktów">
      <div className="ct-list__toolbar">
        <input
          className="ct-search"
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Szukaj kontaktów…"
          aria-label="Szukaj kontaktów po nazwie, organizacji lub e-mailu"
        />
        <button type="button" className="btn btn--primary" onClick={onNew}>
          ＋ Nowy
        </button>
      </div>

      {tags.length > 0 && (
        <div className="ct-tagbar" role="group" aria-label="Filtruj po tagu">
          {tags.map((t) => (
            <button
              key={t}
              type="button"
              className="ct-tag-chip"
              aria-pressed={activeTag === t}
              onClick={() => onToggleTag(t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      <div className="ct-list__count" aria-live="polite">
        {loading
          ? 'Wczytywanie…'
          : error
            ? 'Błąd wczytywania kontaktów.'
            : `${total} ${total === 1 ? 'kontakt' : total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 10 || total % 100 >= 20) ? 'kontakty' : 'kontaktów'}`}
      </div>

      {error ? (
        <div className="ct-status ct-status--error" role="alert">
          Nie udało się wczytać kontaktów.
        </div>
      ) : loading && contacts.length === 0 ? (
        <ul className="ct-items" role="status" aria-busy="true" aria-label="Wczytywanie kontaktów">
          {Array.from({ length: 6 }).map((_, i) => (
            <li key={i}>
              <div className="skeleton" style={{ height: 46, margin: 'var(--space-1) 0', borderRadius: 'var(--radius-md)' }} />
            </li>
          ))}
        </ul>
      ) : !loading && contacts.length === 0 ? (
        <div className="ct-status">
          {search || activeTag
            ? 'Brak wyników dla podanych kryteriów.'
            : 'Brak kontaktów. Dodaj pierwszy kontakt przyciskiem „Nowy”.'}
        </div>
      ) : (
        <ul className="ct-items">
          {contacts.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="ct-item"
                aria-current={activeId === c.id}
                onClick={() => onOpen(c.id)}
              >
                <span className="ct-avatar" aria-hidden="true">
                  {initials(c.displayName)}
                </span>
                <span className="ct-item__main">
                  <span className="ct-item__name">{c.displayName}</span>
                  {subtitle(c) && <span className="ct-item__sub">{subtitle(c)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
