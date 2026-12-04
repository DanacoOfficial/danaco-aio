// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Response } from 'express'
import { SseRegistry } from './sse.registry.js'

/** Atrapa express Response z przechwytywaniem write(). */
function fakeRes() {
  const writes: string[] = []
  const res = {
    writes,
    write: vi.fn((chunk: string) => {
      writes.push(chunk)
      return true
    }),
  }
  return res as unknown as Response & { writes: string[]; write: ReturnType<typeof vi.fn> }
}

let reg: SseRegistry

beforeEach(() => {
  reg = new SseRegistry()
})

describe('add / countFor', () => {
  it('rejestruje połączenie pod kluczem tenant:user', () => {
    const res = fakeRes()
    reg.add('t1', 'u1', res)
    expect(reg.countFor('t1', 'u1')).toBe(1)
  })

  it('wiele połączeń tego samego użytkownika jest zliczanych', () => {
    reg.add('t1', 'u1', fakeRes())
    reg.add('t1', 'u1', fakeRes())
    expect(reg.countFor('t1', 'u1')).toBe(2)
  })

  it('nadaje unikalne id kolejnym połączeniom', () => {
    const a = reg.add('t1', 'u1', fakeRes())
    const b = reg.add('t1', 'u1', fakeRes())
    expect(a.id).not.toBe(b.id)
  })
})

describe('remove', () => {
  it('usuwa konkretne połączenie i czyści pusty zbiór', () => {
    const conn = reg.add('t1', 'u1', fakeRes())
    reg.remove(conn)
    expect(reg.countFor('t1', 'u1')).toBe(0)
  })

  it('usunięcie jednego nie rusza pozostałych', () => {
    const a = reg.add('t1', 'u1', fakeRes())
    reg.add('t1', 'u1', fakeRes())
    reg.remove(a)
    expect(reg.countFor('t1', 'u1')).toBe(1)
  })
})

describe('pushToUser', () => {
  it('wypycha zdarzenie do połączeń użytkownika w formacie SSE', () => {
    const res = fakeRes()
    reg.add('t1', 'u1', res)
    const delivered = reg.pushToUser('t1', 'u1', { event: 'notification', data: { title: 'Cześć' } })
    expect(delivered).toBe(1)
    const out = res.writes.join('')
    expect(out).toContain('event: notification\n')
    expect(out).toContain(`data: ${JSON.stringify({ title: 'Cześć' })}\n\n`)
  })

  it('dociera do wszystkich połączeń użytkownika', () => {
    const a = fakeRes()
    const b = fakeRes()
    reg.add('t1', 'u1', a)
    reg.add('t1', 'u1', b)
    const delivered = reg.pushToUser('t1', 'u1', { event: 'x', data: { n: 1 } })
    expect(delivered).toBe(2)
    expect(a.write).toHaveBeenCalled()
    expect(b.write).toHaveBeenCalled()
  })

  it('izolacja multi-tenant: ten sam userId, inny tenant nie dostaje pushu', () => {
    const mine = fakeRes()
    const other = fakeRes()
    reg.add('t1', 'u1', mine)
    reg.add('t2', 'u1', other)
    const delivered = reg.pushToUser('t1', 'u1', { event: 'x', data: { n: 1 } })
    expect(delivered).toBe(1)
    expect(mine.write).toHaveBeenCalled()
    expect(other.write).not.toHaveBeenCalled()
  })

  it('brak połączeń -> 0 dostarczeń', () => {
    expect(reg.pushToUser('t1', 'nieobecny', { event: 'x', data: {} })).toBe(0)
  })

  it('martwe połączenie (write rzuca) jest usuwane z rejestru', () => {
    const res = fakeRes()
    res.write.mockImplementation(() => {
      throw new Error('EPIPE')
    })
    reg.add('t1', 'u1', res)
    const delivered = reg.pushToUser('t1', 'u1', { event: 'x', data: {} })
    expect(delivered).toBe(0)
    expect(reg.countFor('t1', 'u1')).toBe(0)
  })

  it('dane będące stringiem są zapisywane bez ponownej serializacji', () => {
    const res = fakeRes()
    reg.add('t1', 'u1', res)
    reg.pushToUser('t1', 'u1', { event: 'raw', data: 'gotowy' })
    expect(res.writes.join('')).toContain('data: gotowy\n\n')
  })
})

describe('ping', () => {
  it('zapisuje komentarz keep-alive', () => {
    const res = fakeRes()
    const conn = reg.add('t1', 'u1', res)
    expect(reg.ping(conn)).toBe(true)
    expect(res.writes.join('')).toMatch(/^: ping \d+\n\n$/)
  })

  it('nieudany ping usuwa połączenie i zwraca false', () => {
    const res = fakeRes()
    res.write.mockImplementation(() => {
      throw new Error('socket closed')
    })
    const conn = reg.add('t1', 'u1', res)
    expect(reg.ping(conn)).toBe(false)
    expect(reg.countFor('t1', 'u1')).toBe(0)
  })
})
