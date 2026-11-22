// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Minimalne rozwijanie powtórzeń (MVP). Obsługuje proste reguły iCal RRULE:
 *   FREQ=DAILY|WEEKLY[;INTERVAL=n][;COUNT=n][;UNTIL=YYYYMMDD(THHMMSSZ)]
 * Dla bardziej złożonych reguł (BYDAY, MONTHLY, YEARLY itd.) zwracamy null —
 * wywołujący traktuje wydarzenie jako pojedyncze (przekazuje surowy rrule do klienta).
 */

export interface EventInstance {
  /** Przesunięcie tej instancji względem oryginalnego startAt (ms). */
  startAt: Date
  endAt: Date
}

interface ParsedRule {
  freq: 'DAILY' | 'WEEKLY'
  interval: number
  count?: number
  until?: Date
}

/** Parsuje prosty RRULE; null gdy reguła zawiera nieobsługiwane człony. */
export function parseSimpleRrule(rrule: string): ParsedRule | null {
  const raw = rrule.trim().replace(/^RRULE:/i, '')
  if (!raw) return null

  const parts = new Map<string, string>()
  for (const seg of raw.split(';')) {
    const [k, v] = seg.split('=')
    if (!k || v === undefined) return null
    parts.set(k.toUpperCase().trim(), v.trim())
  }

  const freq = parts.get('FREQ')
  if (freq !== 'DAILY' && freq !== 'WEEKLY') return null

  // Nieobsługiwane człony → traktuj jako złożone (pojedyncze wydarzenie).
  const supported = new Set(['FREQ', 'INTERVAL', 'COUNT', 'UNTIL'])
  for (const key of parts.keys()) {
    if (!supported.has(key)) return null
  }

  let interval = 1
  if (parts.has('INTERVAL')) {
    interval = Number(parts.get('INTERVAL'))
    if (!Number.isInteger(interval) || interval < 1) return null
  }

  let count: number | undefined
  if (parts.has('COUNT')) {
    count = Number(parts.get('COUNT'))
    if (!Number.isInteger(count) || count < 1) return null
  }

  let until: Date | undefined
  if (parts.has('UNTIL')) {
    const parsed = parseIcalDate(parts.get('UNTIL')!)
    if (!parsed) return null
    until = parsed
  }

  return { freq, interval, count, until }
}

/** Parsuje datę iCal: YYYYMMDD lub YYYYMMDDTHHMMSSZ. */
function parseIcalDate(v: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(v)
  if (!m) return null
  const [, y, mo, d, hh = '00', mm = '00', ss = '00'] = m
  const date = new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm, +ss))
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Rozwija powtarzające się wydarzenie do instancji przecinających [rangeFrom, rangeTo].
 * Zwraca null gdy rrule nieobsługiwany (wołający użyje pojedynczego wydarzenia).
 * Bezpiecznik: maksymalnie MAX_INSTANCES iteracji.
 */
const MAX_INSTANCES = 1000

export function expandRecurrence(
  start: Date,
  end: Date,
  rrule: string,
  rangeFrom: Date,
  rangeTo: Date,
): EventInstance[] | null {
  const rule = parseSimpleRrule(rrule)
  if (!rule) return null

  const durationMs = end.getTime() - start.getTime()
  const stepMs = (rule.freq === 'DAILY' ? 86_400_000 : 7 * 86_400_000) * rule.interval

  const instances: EventInstance[] = []
  let occStart = start.getTime()
  let i = 0

  while (i < MAX_INSTANCES) {
    if (rule.count !== undefined && i >= rule.count) break
    if (rule.until && occStart > rule.until.getTime()) break
    if (occStart > rangeTo.getTime()) break

    const occEnd = occStart + durationMs
    // Instancja przecina zakres, jeśli kończy się po starcie zakresu i zaczyna przed końcem.
    if (occEnd >= rangeFrom.getTime() && occStart <= rangeTo.getTime()) {
      instances.push({ startAt: new Date(occStart), endAt: new Date(occEnd) })
    }

    occStart += stepMs
    i++
  }

  return instances
}
