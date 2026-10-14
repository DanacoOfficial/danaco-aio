/**
 * Rozwiązanie koloru wydarzenia: własny kolor wydarzenia ma pierwszeństwo,
 * w przeciwnym razie kolor kalendarza, a na końcu zieleń marki.
 */
import type { CalendarDto, EventDto } from './types'

const BRAND_GREEN = '#0084b2'

export function resolveEventColor(ev: EventDto, calendars: CalendarDto[]): string {
  if (ev.color) return ev.color
  const cal = calendars.find((c) => c.id === ev.calendarId)
  return cal?.color || BRAND_GREEN
}
