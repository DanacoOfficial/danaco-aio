// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Widok miesiąca: siatka 6×7 (poniedziałek → niedziela). Każda komórka to
 * przycisk (dodanie wydarzenia w tym dniu); wydarzenia jako klikalne chipy.
 * Powyżej limitu pokazujemy „+N więcej" (przełączenie do agendy dnia).
 */
import type { CalendarDto, EventDto } from './types'
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  eventKey,
  eventTouchesDay,
  formatTime,
  isSameMonth,
  isToday,
} from './dateUtils'
import { resolveEventColor } from './eventColor'

const MAX_CHIPS = 3

interface MonthViewProps {
  anchor: Date
  events: EventDto[]
  calendars: CalendarDto[]
  onSelectEvent: (ev: EventDto) => void
  onCreateOnDay: (day: Date) => void
  /** Otwiera agendę konkretnego dnia (po kliknięciu „+N więcej"). */
  onOpenDay: (day: Date) => void
}

export function MonthView({
  anchor,
  events,
  calendars,
  onSelectEvent,
  onCreateOnDay,
  onOpenDay,
}: MonthViewProps) {
  const weeks = buildMonthGrid(anchor)

  function eventsForDay(day: Date): EventDto[] {
    return events
      .filter((ev) => eventTouchesDay(new Date(ev.startAt), new Date(ev.endAt), day))
      .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
  }

  return (
    <div className="cal-month">
      <div className="cal-month__weekdays" role="row">
        {WEEKDAY_LABELS.map((wd) => (
          <div key={wd} className="cal-month__weekday" role="columnheader">
            {wd}
          </div>
        ))}
      </div>
      <div className="cal-month__grid">
        {weeks.map((week, wi) => (
          <div key={wi} className="cal-month__week" role="row">
            {week.map((day) => {
              const dayEvents = eventsForDay(day)
              const shown = dayEvents.slice(0, MAX_CHIPS)
              const overflow = dayEvents.length - shown.length
              const outside = !isSameMonth(day, anchor)
              return (
                <div
                  key={day.toISOString()}
                  className={
                    'cal-day' +
                    (outside ? ' cal-day--outside' : '') +
                    (isToday(day) ? ' cal-day--today' : '')
                  }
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
                  <span className="cal-day__num">{day.getDate()}</span>
                  <div className="cal-day__events">
                    {shown.map((ev) => {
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
                          {!ev.allDay && (
                            <span className="cal-chip__time">{formatTime(new Date(ev.startAt))}</span>
                          )}
                          <span className="cal-chip__title">{ev.title}</span>
                        </button>
                      )
                    })}
                    {overflow > 0 && (
                      <button
                        type="button"
                        className="cal-day__more"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpenDay(day)
                        }}
                      >
                        +{overflow} więcej
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
