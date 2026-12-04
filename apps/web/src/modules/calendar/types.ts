// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy modułu kalendarza (front). Kształt odpowiada API /api/calendar/*.
 * Daty przekazywane jako ISO 8601 (string). Kolory w formacie #RRGGBB.
 */

/** Kalendarz użytkownika (scope tenant+user po stronie API). */
export interface CalendarDto {
  id: string
  name: string
  /** Kolor domyślny kalendarza (#RRGGBB) lub null. */
  color: string | null
  isDefault: boolean
  createdAt?: string
  updatedAt?: string
}

/**
 * Wydarzenie w postaci zwróconej przez listEvents. Wydarzenia nawracające
 * (rrule) mogą zostać rozwinięte na instancje — wtedy mają instanceId/occurrence.
 */
export interface EventDto {
  id: string
  calendarId: string
  title: string
  description: string | null
  location: string | null
  /** ISO 8601 początek. */
  startAt: string
  /** ISO 8601 koniec. */
  endAt: string
  allDay: boolean
  rrule: string | null
  /** Kolor wydarzenia (#RRGGBB) lub null — wtedy dziedziczy z kalendarza. */
  color: string | null
  /** Czy to instancja serii powtórzeń. */
  recurring?: boolean
  /** Czy instancja została rozwinięta po stronie serwera. */
  expanded?: boolean
  /** Stabilny identyfikator instancji powtórzenia (id:timestamp). */
  instanceId?: string
  /** Numer wystąpienia w serii (0-based). */
  occurrence?: number
}

export interface ListEventsResponse {
  events: EventDto[]
  from: string
  to: string
}

export interface ListCalendarsResponse {
  calendars: CalendarDto[]
}

/** Dane formularza wydarzenia (tworzenie/edycja). */
export interface EventFormData {
  calendarId?: string
  title: string
  description?: string
  location?: string
  /** ISO 8601 (UTC) — wyliczane z pól lokalnych formularza. */
  startAt: string
  endAt: string
  allDay?: boolean
  rrule?: string | null
  color?: string | null
}

/** Tryb widoku siatki kalendarza. */
export type CalendarView = 'month' | 'week' | 'agenda'
