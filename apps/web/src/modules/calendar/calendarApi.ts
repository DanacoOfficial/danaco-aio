// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API kalendarza (/api/calendar/*). Używa cienkiego klienta
 * src/lib/api.ts (credentials include, typowane błędy ApiClientError).
 * Każde wywołanie przyjmuje opcjonalny AbortSignal (anulowanie zapytań w locie
 * przy zmianie zakresu / odmontowaniu — analogicznie do modułu poczty).
 */
import { api } from '../../lib/api'
import type {
  CalendarDto,
  EventDto,
  EventFormData,
  ListCalendarsResponse,
  ListEventsResponse,
} from './types'

const enc = encodeURIComponent

export const calendarApi = {
  // ---------- kalendarze ----------
  listCalendars: (signal?: AbortSignal) =>
    api.get<ListCalendarsResponse>('/calendar/calendars', signal),
  createCalendar: (
    data: { name: string; color?: string; isDefault?: boolean },
    signal?: AbortSignal,
  ) => api.post<{ calendar: CalendarDto }>('/calendar/calendars', data, signal),
  updateCalendar: (
    calendarId: string,
    data: { name?: string; color?: string; isDefault?: boolean },
    signal?: AbortSignal,
  ) => api.put<{ calendar: CalendarDto }>(`/calendar/calendars/${enc(calendarId)}`, data, signal),
  deleteCalendar: (calendarId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/calendar/calendars/${enc(calendarId)}`, signal),

  // ---------- wydarzenia ----------
  /** Lista wydarzeń w zakresie [from, to] (ISO). Opcjonalnie filtr po kalendarzu. */
  listEvents: (
    params: { from: string; to: string; calendarId?: string },
    signal?: AbortSignal,
  ) => {
    const q = new URLSearchParams({ from: params.from, to: params.to })
    if (params.calendarId) q.set('calendarId', params.calendarId)
    return api.get<ListEventsResponse>(`/calendar/events?${q.toString()}`, signal)
  },
  createEvent: (data: EventFormData, signal?: AbortSignal) =>
    api.post<{ event: EventDto }>('/calendar/events', data, signal),
  updateEvent: (eventId: string, data: Partial<EventFormData>, signal?: AbortSignal) =>
    api.put<{ event: EventDto }>(`/calendar/events/${enc(eventId)}`, data, signal),
  deleteEvent: (eventId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/calendar/events/${enc(eventId)}`, signal),
}
