// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi } from 'vitest'
import { ImapEngine, mapEnvelope, paginateUids, type EngineAccount } from './imap.engine.js'

const acct: EngineAccount = {
  poolKey: 't1:a1',
  email: 'biuro@danacogroup.com.pl',
  imapHost: 'ssl0.ovh.net',
  imapPort: 993,
  imapSecure: true,
  username: 'biuro@danacogroup.com.pl',
  password: 'tajne',
}

describe('mapEnvelope', () => {
  it('mapuje kopertę IMAP na ujednolicony kształt', () => {
    const m = {
      uid: 42,
      size: 1234,
      flags: new Set(['\\Seen', '\\Flagged']),
      envelope: {
        subject: 'Faktura 03/2026',
        from: [{ name: 'Jan Kowalski', address: 'jan@firma.pl' }],
        to: [{ name: '', address: 'biuro@danacogroup.com.pl' }],
        date: new Date('2026-06-01T10:00:00.000Z'),
      },
      bodyStructure: { childNodes: [{ disposition: 'attachment' }] },
    }
    const env = mapEnvelope(m)
    expect(env.uid).toBe(42)
    expect(env.subject).toBe('Faktura 03/2026')
    expect(env.from).toEqual([{ name: 'Jan Kowalski', address: 'jan@firma.pl' }])
    expect(env.fromText).toBe('Jan Kowalski')
    expect(env.to[0].address).toBe('biuro@danacogroup.com.pl')
    expect(env.date).toBe('2026-06-01T10:00:00.000Z')
    expect(env.seen).toBe(true)
    expect(env.flagged).toBe(true)
    expect(env.answered).toBe(false)
    expect(env.size).toBe(1234)
    expect(env.hasAttachments).toBe(true)
  })

  it('uzupełnia braki: temat zastępczy, fromText z adresu, brak załączników', () => {
    const env = mapEnvelope({
      uid: 7,
      flags: [],
      envelope: { from: [{ address: 'noreply@x.pl' }] },
      internalDate: new Date('2026-05-05T08:00:00.000Z'),
    })
    expect(env.subject).toBe('(bez tematu)')
    expect(env.fromText).toBe('noreply@x.pl')
    expect(env.date).toBe('2026-05-05T08:00:00.000Z')
    expect(env.hasAttachments).toBe(false)
    expect(env.flags).toEqual([])
  })
})

describe('paginateUids (paginacja PO UID, nie po seq)', () => {
  const uids = [3, 1, 10, 7, 5, 2, 9, 8, 6, 4] // celowo nieposortowane

  it('sortuje malejąco i zwraca pierwszą stronę', () => {
    expect(paginateUids(uids, 0, 3)).toEqual([10, 9, 8])
  })

  it('respektuje offset (kolejna strona, bez nakładania)', () => {
    expect(paginateUids(uids, 3, 3)).toEqual([7, 6, 5])
  })

  it('strony nie nakładają się i pokrywają cały zbiór', () => {
    const p1 = paginateUids(uids, 0, 4)
    const p2 = paginateUids(uids, 4, 4)
    const p3 = paginateUids(uids, 8, 4)
    expect([...p1, ...p2, ...p3]).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
    expect(new Set([...p1, ...p2, ...p3]).size).toBe(10)
  })

  it('offset poza zakresem -> pusta strona', () => {
    expect(paginateUids(uids, 100, 10)).toEqual([])
  })

  it('nie mutuje wejściowej tablicy', () => {
    const input = [...uids]
    paginateUids(input, 0, 5)
    expect(input).toEqual(uids)
  })
})

describe('ImapEngine.listMessages', () => {
  function fakeClient(allUids: number[]) {
    return {
      getMailboxLock: vi.fn().mockResolvedValue({ release: vi.fn() }),
      search: vi.fn().mockResolvedValue(allUids),
      fetch: vi.fn().mockImplementation((seq: string) => {
        const wanted = seq.split(',').map((n) => parseInt(n, 10))
        return (async function* () {
          for (const uid of wanted) {
            yield { uid, flags: new Set<string>(), envelope: { subject: `msg-${uid}` } }
          }
        })()
      }),
    }
  }

  it('paginuje po UID: pobiera tylko UID-y bieżącej strony, total = pełny zbiór', async () => {
    const engine = new ImapEngine()
    const client = fakeClient([3, 1, 10, 7, 5, 2, 9, 8, 6, 4])
    // obejście puli/połączenia — testujemy logikę paginacji
    vi.spyOn(engine as any, 'withImap').mockImplementation(((_a: any, fn: any) => fn(client)) as any)

    const res = await engine.listMessages(acct, 'INBOX', { limit: 3, offset: 3 })

    expect(res.total).toBe(10)
    expect(res.offset).toBe(3)
    expect(res.limit).toBe(3)
    // fetch wywołany dla strony [7,6,5] (UID malejąco)
    expect(client.fetch).toHaveBeenCalledTimes(1)
    expect(client.fetch.mock.calls[0][0]).toBe('7,6,5')
    // wynik posortowany malejąco po UID
    expect(res.messages.map((m) => m.uid)).toEqual([7, 6, 5])
  })

  it('pusty folder -> brak fetch, pusta lista', async () => {
    const engine = new ImapEngine()
    const client = fakeClient([])
    vi.spyOn(engine as any, 'withImap').mockImplementation(((_a: any, fn: any) => fn(client)) as any)

    const res = await engine.listMessages(acct, 'INBOX', { limit: 50, offset: 0 })
    expect(res.total).toBe(0)
    expect(res.messages).toEqual([])
    expect(client.fetch).not.toHaveBeenCalled()
  })

  it('wyszukiwanie używa search OR i paginuje wynikowe UID-y', async () => {
    const engine = new ImapEngine()
    const client = fakeClient([100, 50, 75, 25])
    vi.spyOn(engine as any, 'withImap').mockImplementation(((_a: any, fn: any) => fn(client)) as any)

    const res = await engine.listMessages(acct, 'INBOX', { limit: 2, offset: 0, search: 'faktura' })
    expect(client.search).toHaveBeenCalledWith(
      { or: [{ subject: 'faktura' }, { from: 'faktura' }, { to: 'faktura' }, { body: 'faktura' }] },
      { uid: true },
    )
    expect(res.total).toBe(4)
    expect(res.messages.map((m) => m.uid)).toEqual([100, 75])
  })
})
