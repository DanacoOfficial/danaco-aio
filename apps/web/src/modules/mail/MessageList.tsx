// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Lista wiadomości: wyszukiwanie (debounce), zaznaczanie wielokrotne z akcjami
 * masowymi (audyt K2), paginacja przez "Załaduj więcej" + infinite scroll
 * (IntersectionObserver). Każdy wiersz pokazuje nadawcę, temat, datę, ikony
 * (załącznik, flaga przełączalna). Dostępność: lista przycisków, aria-current
 * na otwartej wiadomości, checkboxy z etykietami.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MailEnvelope, MailFolder } from './types'
import { formatMailDate } from './utils'
import { Icon } from '../../lib/Icon'

interface MessageListProps {
  messages: MailEnvelope[]
  total: number
  loading: boolean
  error: boolean
  activeUid: number | null
  search: string
  onSearchChange: (s: string) => void
  onOpen: (uid: number) => void
  onToggleFlag: (uid: number, value: boolean) => void
  hasNextPage: boolean
  isFetchingNextPage: boolean
  onLoadMore: () => void
  onRefresh: () => void
  // zaznaczanie wielokrotne + akcje masowe
  selected: Set<number>
  onToggleSelect: (uid: number, checked: boolean) => void
  onSelectAll: (checked: boolean) => void
  onBulkRead: (read: boolean) => void
  onBulkArchive: () => void
  onBulkSpam: () => void
  onBulkDelete: () => void
  folders: MailFolder[]
}

export function MessageList(props: MessageListProps) {
  const {
    messages,
    total,
    loading,
    error,
    activeUid,
    search,
    onSearchChange,
    onOpen,
    onToggleFlag,
    hasNextPage,
    isFetchingNextPage,
    onLoadMore,
    onRefresh,
    selected,
    onToggleSelect,
    onSelectAll,
    onBulkRead,
    onBulkArchive,
    onBulkSpam,
    onBulkDelete,
  } = props

  // Debounce pola wyszukiwania (lokalny stan -> rzadsze zapytania).
  const [searchInput, setSearchInput] = useState(search)
  useEffect(() => {
    setSearchInput(search)
  }, [search])
  useEffect(() => {
    const t = setTimeout(() => {
      if (searchInput !== search) onSearchChange(searchInput.trim())
    }, 350)
    return () => clearTimeout(t)
  }, [searchInput, search, onSearchChange])

  // Infinite scroll: obserwujemy sentinel na końcu listy.
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasNextPage) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) onLoadMore()
      },
      { rootMargin: '200px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, onLoadMore])

  const allSelected = useMemo(
    () => messages.length > 0 && messages.every((m) => selected.has(m.uid)),
    [messages, selected],
  )
  const someSelected = selected.size > 0

  return (
    <section className="mail-list" aria-label="Lista wiadomości">
      <div className="mail-list__toolbar">
        <label className="sr-only" htmlFor="mail-search">
          Szukaj w wiadomościach
        </label>
        <input
          id="mail-search"
          type="search"
          className="mail-search"
          placeholder="Szukaj (temat, nadawca, treść)…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onRefresh}
          aria-label="Odśwież listę"
          title="Odśwież"
        >
          <Icon name="refresh" size={16} />
        </button>
      </div>

      {messages.length > 0 && (
        <div className="mail-bulkbar">
          <label className="mail-bulkbar__count">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = someSelected && !allSelected
              }}
              onChange={(e) => onSelectAll(e.target.checked)}
              aria-label="Zaznacz wszystkie wiadomości"
            />{' '}
            {someSelected ? `Zaznaczono: ${selected.size}` : `Wiadomości: ${total}`}
          </label>
          {someSelected && (
            <>
              <button type="button" className="btn btn--ghost" onClick={() => onBulkRead(true)}>
                Przeczytane
              </button>
              <button type="button" className="btn btn--ghost" onClick={() => onBulkRead(false)}>
                Nieprzeczytane
              </button>
              <button type="button" className="btn btn--ghost" onClick={onBulkArchive}>
                Archiwizuj
              </button>
              <button type="button" className="btn btn--ghost" onClick={onBulkSpam}>
                Spam
              </button>
              <button type="button" className="btn btn--ghost" onClick={onBulkDelete}>
                Usuń
              </button>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="mail-status mail-status--error" role="alert">
          Nie udało się wczytać wiadomości.
        </p>
      )}

      {loading && messages.length === 0 && (
        <ul className="mail-items" role="status" aria-label="Wczytywanie wiadomości" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <li key={i} className="mail-item mail-item--skeleton" aria-hidden="true">
              <span className="skeleton" style={{ width: 18, height: 18, borderRadius: 4 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className="skeleton skeleton--text" style={{ width: `${55 + ((i * 7) % 35)}%` }} />
                <span className="skeleton skeleton--text" style={{ width: `${70 + ((i * 5) % 25)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {!loading && !error && messages.length === 0 && (
        <p className="mail-status">Brak wiadomości w tym folderze.</p>
      )}

      <ul className="mail-items">
        {messages.map((m) => {
          const isOpen = m.uid === activeUid
          const checked = selected.has(m.uid)
          const senderName = m.fromText || (m.from[0]?.address ?? '(nieznany)')
          return (
            <li key={m.uid}>
              <div
                className={
                  'mail-item' +
                  (m.seen ? '' : ' mail-item--unread') +
                  (isOpen ? '' : '')
                }
                aria-current={isOpen ? 'true' : undefined}
              >
                <input
                  className="mail-item__check"
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => onToggleSelect(m.uid, e.target.checked)}
                  aria-label={`Zaznacz wiadomość: ${m.subject}`}
                />
                <button
                  type="button"
                  className="mail-item__main"
                  onClick={() => onOpen(m.uid)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    textAlign: 'left',
                    padding: 0,
                    font: 'inherit',
                    color: 'inherit',
                    cursor: 'pointer',
                    minWidth: 0,
                  }}
                >
                  <span className="mail-item__row">
                    <span className="mail-item__from">{senderName}</span>
                  </span>
                  <span className="mail-item__subject">{m.subject}</span>
                </button>
                <span className="mail-item__meta">
                  <span>{formatMailDate(m.date)}</span>
                  <span className="mail-item__icons">
                    {m.hasAttachments && <span aria-label="Z załącznikiem"><Icon name="paperclip" size={13} /></span>}
                    <button
                      type="button"
                      className="mail-flag-btn"
                      aria-pressed={m.flagged}
                      aria-label={m.flagged ? 'Usuń flagę' : 'Oflaguj'}
                      title={m.flagged ? 'Usuń flagę' : 'Oflaguj'}
                      onClick={() => onToggleFlag(m.uid, !m.flagged)}
                    >
                      <Icon name="star" size={14} filled={m.flagged} />
                    </button>
                  </span>
                </span>
              </div>
            </li>
          )
        })}
      </ul>

      <div ref={sentinelRef} aria-hidden="true" />

      {hasNextPage && (
        <div className="mail-loadmore">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={onLoadMore}
            disabled={isFetchingNextPage}
          >
            {isFetchingNextPage ? 'Wczytywanie…' : 'Załaduj więcej'}
          </button>
        </div>
      )}
    </section>
  )
}
