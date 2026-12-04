// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Czyste helpery dat dla kalendarza. Pracujemy w czasie LOKALNYM przeglądarki
 * (siatka, etykiety), a do API wysyłamy ISO 8601 (UTC, przez Date.toISOString()).
 * Tydzień zaczyna się w PONIEDZIAŁEK (locale PL). Bez zewnętrznych zależności.
 */

export const WEEKDAY_LABELS = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'] as const
export const MONTH_LABELS = [
  'styczeń',
  'luty',
  'marzec',
  'kwiecień',
  'maj',
  'czerwiec',
  'lipiec',
  'sierpień',
  'wrzesień',
  'październik',
  'listopad',
  'grudzień',
] as const

/** Kopia daty wyzerowana do północy (czas lokalny). */
export function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/** Koniec dnia (23:59:59.999, czas lokalny). */
export function endOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export function addMonths(d: Date, n: number): Date {
  const x = new Date(d)
  x.setMonth(x.getMonth() + n)
  return x
}

/** Indeks dnia tygodnia z poniedziałkiem = 0 ... niedzielą = 6. */
export function isoWeekday(d: Date): number {
  return (d.getDay() + 6) % 7
}

/** Poniedziałek tygodnia zawierającego datę (północ, lokalnie). */
export function startOfWeek(d: Date): Date {
  return startOfDay(addDays(d, -isoWeekday(d)))
}

/** Pierwszy dzień miesiąca (północ, lokalnie). */
export function startOfMonth(d: Date): Date {
  const x = startOfDay(d)
  x.setDate(1)
  return x
}

/** Ostatni dzień miesiąca (północ, lokalnie). */
export function endOfMonth(d: Date): Date {
  const x = startOfMonth(d)
  x.setMonth(x.getMonth() + 1)
  return startOfDay(addDays(x, -1))
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

export function isToday(d: Date): boolean {
  return isSameDay(d, new Date())
}

/**
 * Buduje siatkę miesiąca jako tablicę 6 tygodni × 7 dni (zawsze 42 komórki),
 * wyrównaną do poniedziałku. Dni z sąsiednich miesięcy są dołączane do pełnych tygodni.
 */
export function buildMonthGrid(monthAnchor: Date): Date[][] {
  const first = startOfMonth(monthAnchor)
  const gridStart = startOfWeek(first)
  const weeks: Date[][] = []
  for (let w = 0; w < 6; w++) {
    const row: Date[] = []
    for (let d = 0; d < 7; d++) {
      row.push(addDays(gridStart, w * 7 + d))
    }
    weeks.push(row)
  }
  return weeks
}

/** Siedem dni tygodnia (poniedziałek → niedziela) zawierającego datę. */
export function buildWeekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

const timeFmt = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
const dayMonthFmt = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short' })
const fullFmt = new Intl.DateTimeFormat('pl-PL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

export function formatTime(d: Date): string {
  return timeFmt.format(d)
}

export function formatDayLong(d: Date): string {
  return dayFmt.format(d)
}

export function formatDayMonth(d: Date): string {
  return dayMonthFmt.format(d)
}

export function formatFullDate(d: Date): string {
  return fullFmt.format(d)
}

/** Etykieta nagłówka miesiąca, np. „czerwiec 2026". */
export function formatMonthTitle(d: Date): string {
  return `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`
}

/** Etykieta nagłówka tygodnia, np. „22 cze – 28 cze 2026". */
export function formatWeekTitle(anchor: Date): string {
  const days = buildWeekDays(anchor)
  const a = days[0]
  const b = days[6]
  return `${formatDayMonth(a)} – ${formatDayMonth(b)} ${b.getFullYear()}`
}

/**
 * Konwersja Date → wartość pola <input type="datetime-local"> (lokalny czas,
 * bez strefy). Format: YYYY-MM-DDTHH:mm.
 */
export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  )
}

/** Konwersja Date → wartość pola <input type="date"> (lokalny czas). */
export function toDateInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Parsuje wartość datetime-local (lokalną) na Date. */
export function fromLocalInputValue(v: string): Date {
  // new Date('YYYY-MM-DDTHH:mm') jest interpretowane jako czas lokalny.
  return new Date(v)
}

/** Parsuje wartość date (lokalną, północ) na Date. */
export function fromDateInputValue(v: string): Date {
  const [y, m, d] = v.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1, 0, 0, 0, 0)
}

/**
 * Czy wydarzenie [start,end] przecina dany dzień (lokalnie). Wydarzenia
 * całodniowe i wielodniowe traktujemy po nakładaniu się zakresów.
 */
export function eventTouchesDay(start: Date, end: Date, day: Date): boolean {
  return start.getTime() <= endOfDay(day).getTime() && end.getTime() >= startOfDay(day).getTime()
}

/** Stabilny klucz Reacta dla wydarzenia/instancji. */
export function eventKey(ev: { id: string; instanceId?: string }): string {
  return ev.instanceId ?? ev.id
}
