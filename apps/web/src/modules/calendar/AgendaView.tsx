// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Widok agendy (lista): wydarzenia z bieżącego zakresu pogrupowane po dniach,
 * posortowane chronologicznie. Każdy wiersz otwiera edycję wydarzenia.
 */
import type { CalendarDto, EventDto } from './types'
import {
  eventKey,
  formatDayLong,
  formatTime,
  isToday,
  startOfDay,
} from './dateUtils'
import { resolveEventColor } from './eventColor'

interface AgendaViewProps {
  events: EventDto[]
  calendars: CalendarDto[]
  onSelectEvent: (ev: EventDto) => void
}

interface DayGroup {
  day: Date
  key: string
  items: EventDto[]
}

/** Grupuje wydarzenia po dniu rozpoczęcia (lokalnie), zachowując porządek czasu. */
function groupByDay(events: EventDto[]): DayGroup[] {
  const map = new Map<string, DayGroup>()
  const sorted = [...events].sort(
    (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime(),
  )
  for (const ev of sorted) {
    const day = startOfDay(new Date(ev.startAt))
    const key = day.toISOString()
    let g = map.get(key)
    if (!g) {
      g = { day, key, items: [] }
      map.set(key, g)
    }
    g.items.push(ev)
  }
  return [...map.values()]
}

export function AgendaView({ events, calendars, onSelectEvent }: AgendaViewProps) {
  const groups = groupByDay(events)

  if (groups.length === 0) {
    return <div className="cal-status">Brak wydarzeń w wybranym zakresie.</div>
  }

  return (
    <ul className="cal-agenda">
      {groups.map((g) => (
        <li key={g.key} className="cal-agenda__group">
          <h3 className={'cal-agenda__date' + (isToday(g.day) ? ' cal-agenda__date--today' : '')}>
            {formatDayLong(g.day)}
          </h3>
          <div className="cal-agenda__items">
            {g.items.map((ev) => {
              const c = resolveEventColor(ev, calendars)
              return (
                <button
                  key={eventKey(ev)}
                  type="button"
                  className="cal-agenda__item"
                  onClick={() => onSelectEvent(ev)}
                >
                  <span className="cal-agenda__bar" style={{ background: c }} aria-hidden="true" />
                  <span className="cal-agenda__time">
                    {ev.allDay
                      ? 'Cały dzień'
                      : `${formatTime(new Date(ev.startAt))}–${formatTime(new Date(ev.endAt))}`}
                  </span>
                  <span className="cal-agenda__title">
                    {ev.title}
                    {ev.location && <span className="cal-agenda__loc">{ev.location}</span>}
                  </span>
                </button>
              )
            })}
          </div>
        </li>
      ))}
    </ul>
  )
}
