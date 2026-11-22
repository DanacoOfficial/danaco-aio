// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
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
