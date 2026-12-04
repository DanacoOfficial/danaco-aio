// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Widok tygodnia: 7 kolumn (poniedziałek → niedziela). Każda kolumna ma nagłówek
 * z dniem i listę wydarzeń (chipy). Kliknięcie pustego obszaru kolumny dodaje
 * wydarzenie w tym dniu; kliknięcie chipa otwiera edycję.
 */
import type { CalendarDto, EventDto } from './types'
import {
  WEEKDAY_LABELS,
  buildWeekDays,
  eventKey,
  eventTouchesDay,
  formatTime,
  isToday,
} from './dateUtils'
import { resolveEventColor } from './eventColor'

interface WeekViewProps {
  anchor: Date
  events: EventDto[]
  calendars: CalendarDto[]
  onSelectEvent: (ev: EventDto) => void
  onCreateOnDay: (day: Date) => void
}

export function WeekView({ anchor, events, calendars, onSelectEvent, onCreateOnDay }: WeekViewProps) {
  const days = buildWeekDays(anchor)

  function eventsForDay(day: Date): EventDto[] {
    return events
      .filter((ev) => eventTouchesDay(new Date(ev.startAt), new Date(ev.endAt), day))
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
  }

  return (
    <div className="cal-week">
      {days.map((day, i) => {
        const dayEvents = eventsForDay(day)
        const today = isToday(day)
        return (
          <div key={day.toISOString()} className="cal-week__col">
            <div className={'cal-week__head' + (today ? ' cal-week__head--today' : '')}>
              <span className="cal-week__wd">{WEEKDAY_LABELS[i]}</span>
              <span className="cal-week__num">{day.getDate()}</span>
            </div>
            <div
              className="cal-week__list"
              role="button"
              tabIndex={0}
              aria-label={`Dodaj wydarzenie ${day.toLocaleDateString('pl-PL')}`}
              onClick={() => onCreateOnDay(day)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onCreateOnDay(day)
                }
              }}
            >
              {dayEvents.length === 0 && (
                <span className="cal-week__wd" aria-hidden="true">
                  —
                </span>
              )}
              {dayEvents.map((ev) => {
                const c = resolveEventColor(ev, calendars)
                return (
                  <button
                    key={eventKey(ev)}
                    type="button"
                    className="cal-chip"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectEvent(ev)
                    }}
                    title={ev.title}
                  >
                    <span className="cal-chip__dot" style={{ background: c }} aria-hidden="true" />
                    <span className="cal-chip__title">
                      {!ev.allDay && (
                        <span className="cal-chip__time">{formatTime(new Date(ev.startAt))} </span>
                      )}
                      {ev.title}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
