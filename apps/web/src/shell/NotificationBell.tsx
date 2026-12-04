// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { useEffect, useRef, useState } from 'react'
import { useNotifications, type AppNotification } from '../lib/notifications'
import { realtime, type RealtimeStatus } from '../lib/realtime'
import { Icon } from '../lib/Icon'

/** Względny czas po polsku (krótki). */
function relTime(iso: string): string {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return ''
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  if (s < 60) return 'teraz'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min temu`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} godz. temu`
  return `${Math.round(h / 24)} dni temu`
}

const STATUS_LABEL: Record<RealtimeStatus, string> = {
  open: 'Na żywo',
  connecting: 'Łączenie…',
  closed: 'Offline',
}

/**
 * NotificationBell — konsument warstwy realtime w powłoce (audyt: SSE bez konsumenta w UI).
 * Dzwonek z licznikiem nieprzeczytanych + dropdown listy. Napływ na żywo przez SSE
 * (useNotifications nasłuchuje zdarzenia 'notification'); wskaźnik stanu połączenia.
 */
export function NotificationBell() {
  const { notifications, unreadCount, isLoading, markRead, markAllRead, isMarking } = useNotifications()
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<RealtimeStatus>(realtime.getStatus())
  const ref = useRef<HTMLDivElement>(null)

  // Wskaźnik połączenia realtime („na żywo").
  useEffect(() => realtime.onStatus(setStatus), [])

  // Zamknięcie po kliknięciu poza panelem / Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const onItemClick = (n: AppNotification) => {
    if (!n.read) markRead(n.id)
  }

  return (
    <div className="notif" ref={ref}>
      <button
        type="button"
        className="notif__btn"
        aria-label={`Powiadomienia${unreadCount > 0 ? ` (${unreadCount} nieprzeczytanych)` : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
        title={STATUS_LABEL[status]}
      >
        <Icon name="bell" size={19} />
        <span className={`notif__live notif__live--${status}`} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notif__badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="notif__panel" role="dialog" aria-label="Powiadomienia">
          <div className="notif__head">
            <strong>Powiadomienia</strong>
            <span className={`notif__status notif__status--${status}`}>{STATUS_LABEL[status]}</span>
            {unreadCount > 0 && (
              <button
                type="button"
                className="notif__readall"
                onClick={() => markAllRead()}
                disabled={isMarking}
              >
                <Icon name="check" size={14} /> Oznacz wszystkie
              </button>
            )}
          </div>

          <div className="notif__list">
            {isLoading ? (
              <>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="notif__item" aria-hidden="true">
                    <span className="skeleton skeleton--text" style={{ width: '60%' }} />
                    <span className="skeleton skeleton--text" style={{ width: '85%' }} />
                  </div>
                ))}
              </>
            ) : notifications.length === 0 ? (
              <p className="notif__empty">Brak powiadomień.</p>
            ) : (
              notifications.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className={`notif__item ${n.read ? '' : 'is-unread'}`}
                  onClick={() => onItemClick(n)}
                >
                  <span className="notif__item-title">
                    {!n.read && <span className="notif__dot" aria-hidden="true" />}
                    {n.title}
                  </span>
                  {n.body && <span className="notif__item-body">{n.body}</span>}
                  <span className="notif__item-time">{relTime(n.createdAt)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
