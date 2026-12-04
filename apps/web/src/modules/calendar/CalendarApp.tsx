// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Główny komponent modułu kalendarza. Zarządza stanem widoku (miesiąc/tydzień/
 * agenda), datą-kotwicą, filtrem kalendarza oraz modalem wydarzenia. Pobiera
 * kalendarze i wydarzenia z /api/calendar/* przez React Query (AbortController).
 *
 * Zakres zapytania o wydarzenia wyliczany jest z widoku i kotwicy:
 *  - miesiąc: pełna siatka 6 tygodni (obejmuje dni sąsiednich miesięcy),
 *  - tydzień: poniedziałek → niedziela,
 *  - agenda: bieżący miesiąc.
 */
import { useMemo, useState } from 'react'
import { errorMessage } from '../../lib/api'
import { useCalendars, useEvents } from './hooks'
import type { CalendarView, EventDto } from './types'
import {
  addDays,
  addMonths,
  buildMonthGrid,
  endOfDay,
  endOfMonth,
  formatMonthTitle,
  formatWeekTitle,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from './dateUtils'
import { MonthView } from './MonthView'
import { WeekView } from './WeekView'
import { AgendaView } from './AgendaView'
import { EventModal } from './EventModal'
import './calendar.css'

type ModalState =
  | { mode: 'closed' }
  | { mode: 'create'; start: Date | null }
  | { mode: 'edit'; event: EventDto }

const VIEW_LABELS: { value: CalendarView; label: string }[] = [
  { value: 'month', label: 'Miesiąc' },
  { value: 'week', label: 'Tydzień' },
  { value: 'agenda', label: 'Lista' },
]

export function CalendarApp() {
  const [view, setView] = useState<CalendarView>('month')
  const [anchor, setAnchor] = useState<Date>(() => new Date())
  const [calendarFilter, setCalendarFilter] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalState>({ mode: 'closed' })

  // Zakres dat zapytania zależny od widoku i kotwicy.
  const range = useMemo(() => {
    if (view === 'week') {
      const start = startOfWeek(anchor)
      return { from: start, to: endOfDay(addDays(start, 6)) }
    }
    if (view === 'agenda') {
      return { from: startOfMonth(anchor), to: endOfDay(endOfMonth(anchor)) }
    }
    // miesiąc: pełna siatka (pierwsza komórka → ostatnia komórka)
    const grid = buildMonthGrid(anchor)
    return { from: grid[0][0], to: endOfDay(grid[5][6]) }
  }, [view, anchor])

  const fromISO = range.from.toISOString()
  const toISO = range.to.toISOString()

  const calendarsQ = useCalendars()
  const eventsQ = useEvents(fromISO, toISO, calendarFilter)

  const calendars = calendarsQ.data ?? []
  const events = eventsQ.data ?? []
  const defaultCalendarId =
    calendars.find((c) => c.isDefault)?.id ?? calendars[0]?.id ?? null

  const title = view === 'week' ? formatWeekTitle(anchor) : formatMonthTitle(anchor)

  function goPrev() {
    setAnchor((a) => (view === 'week' ? addDays(a, -7) : addMonths(a, -1)))
  }
  function goNext() {
    setAnchor((a) => (view === 'week' ? addDays(a, 7) : addMonths(a, 1)))
  }
  function goToday() {
    setAnchor(new Date())
  }

  function openCreate(start: Date | null) {
    setModal({ mode: 'create', start })
  }
  function openEdit(ev: EventDto) {
    setModal({ mode: 'edit', event: ev })
  }
  function closeModal() {
    setModal({ mode: 'closed' })
  }

  // „+N więcej" w widoku miesiąca: przejdź do listy zawężonej do dnia.
  function openDayAgenda(day: Date) {
    setAnchor(startOfDay(day))
    setView('agenda')
  }

  const loading = eventsQ.isLoading || calendarsQ.isLoading
  const error = eventsQ.error ?? calendarsQ.error

  return (
    <div className="cal-root">
      <div className="cal-toolbar">
        <h1 className="cal-toolbar__title">{title}</h1>

        <div className="cal-toolbar__nav">
          <button type="button" className="cal-nav-btn" onClick={goPrev} aria-label="Poprzedni okres">
            ‹
          </button>
          <button type="button" className="cal-nav-btn" onClick={goToday}>
            Dziś
          </button>
          <button type="button" className="cal-nav-btn" onClick={goNext} aria-label="Następny okres">
            ›
          </button>
        </div>

        <div className="cal-toolbar__spacer" />

        <div
          className="cal-viewswitch"
          role="group"
          aria-label="Zmień widok kalendarza"
        >
          {VIEW_LABELS.map((v) => (
            <button
              key={v.value}
              type="button"
              className="cal-viewswitch__btn"
              aria-pressed={view === v.value}
              onClick={() => setView(v.value)}
            >
              {v.label}
            </button>
          ))}
        </div>

        <label htmlFor="cal-filter" style={{ position: 'absolute', left: -9999 }}>
          Filtruj po kalendarzu
        </label>
        <select
          id="cal-filter"
          className="cal-calselect"
          value={calendarFilter ?? ''}
          onChange={(e) => setCalendarFilter(e.target.value || null)}
        >
          <option value="">Wszystkie kalendarze</option>
          {calendars.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <button type="button" className="btn btn--gold" onClick={() => openCreate(null)}>
          ＋ Wydarzenie
        </button>
      </div>

      <div className="cal-body">
        {error ? (
          <div className="cal-status cal-status--error" role="alert">
            {errorMessage(error)}
          </div>
        ) : loading && events.length === 0 ? (
          <div className="cal-status">Wczytywanie kalendarza…</div>
        ) : view === 'month' ? (
          <MonthView
            anchor={anchor}
            events={events}
            calendars={calendars}
            onSelectEvent={openEdit}
            onCreateOnDay={(d) => openCreate(d)}
            onOpenDay={openDayAgenda}
          />
        ) : view === 'week' ? (
          <WeekView
            anchor={anchor}
            events={events}
            calendars={calendars}
            onSelectEvent={openEdit}
            onCreateOnDay={(d) => openCreate(d)}
          />
        ) : (
          <AgendaView events={events} calendars={calendars} onSelectEvent={openEdit} />
        )}
      </div>

      {modal.mode !== 'closed' && (
        <EventModal
          key={
            modal.mode === 'edit'
              ? `edit:${modal.event.id}`
              : `create:${modal.start?.toISOString() ?? 'new'}`
          }
          calendars={calendars}
          event={modal.mode === 'edit' ? modal.event : null}
          initialStart={modal.mode === 'create' ? modal.start : null}
          defaultCalendarId={defaultCalendarId}
          onClose={closeModal}
        />
      )}
    </div>
  )
}
