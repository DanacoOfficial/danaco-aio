// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect } from 'vitest'
import { parseSimpleRrule, expandRecurrence } from './recurrence.js'

describe('parseSimpleRrule', () => {
  it('parsuje proste DAILY z INTERVAL i COUNT', () => {
    const r = parseSimpleRrule('FREQ=DAILY;INTERVAL=2;COUNT=5')
    expect(r).toEqual({ freq: 'DAILY', interval: 2, count: 5, until: undefined })
  })

  it('akceptuje prefiks RRULE:', () => {
    const r = parseSimpleRrule('RRULE:FREQ=WEEKLY')
    expect(r?.freq).toBe('WEEKLY')
    expect(r?.interval).toBe(1)
  })

  it('zwraca null dla złożonych reguł (BYDAY)', () => {
    expect(parseSimpleRrule('FREQ=WEEKLY;BYDAY=MO,WE')).toBeNull()
  })

  it('zwraca null dla nieobsługiwanej częstotliwości (MONTHLY)', () => {
    expect(parseSimpleRrule('FREQ=MONTHLY')).toBeNull()
  })
})

describe('expandRecurrence', () => {
  it('rozwija codzienne wydarzenie w zakresie', () => {
    const start = new Date('2026-06-01T09:00:00.000Z')
    const end = new Date('2026-06-01T10:00:00.000Z')
    const inst = expandRecurrence(
      start,
      end,
      'FREQ=DAILY;COUNT=10',
      new Date('2026-06-03T00:00:00.000Z'),
      new Date('2026-06-05T23:59:59.000Z'),
    )
    expect(inst).not.toBeNull()
    expect(inst!.map((i) => i.startAt.toISOString())).toEqual([
      '2026-06-03T09:00:00.000Z',
      '2026-06-04T09:00:00.000Z',
      '2026-06-05T09:00:00.000Z',
    ])
  })

  it('respektuje UNTIL', () => {
    const start = new Date('2026-06-01T09:00:00.000Z')
    const end = new Date('2026-06-01T10:00:00.000Z')
    const inst = expandRecurrence(
      start,
      end,
      'FREQ=WEEKLY;UNTIL=20260615T100000Z',
      new Date('2026-06-01T00:00:00.000Z'),
      new Date('2026-07-01T00:00:00.000Z'),
    )
    // 1, 8, 15 czerwca (start 15.06 09:00 <= UNTIL 15.06 10:00); 22 już poza UNTIL.
    expect(inst!.length).toBe(3)
  })

  it('zwraca null dla złożonego rrule (wołający użyje pojedynczego wydarzenia)', () => {
    const start = new Date('2026-06-01T09:00:00.000Z')
    const end = new Date('2026-06-01T10:00:00.000Z')
    expect(
      expandRecurrence(start, end, 'FREQ=MONTHLY', start, new Date('2026-12-01T00:00:00.000Z')),
    ).toBeNull()
  })
})
