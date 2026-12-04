// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PluginKvStore } from './kv.store.js'

/**
 * Testy PluginKvStore — scoping po (tenantId, pluginId) i podstawowe operacje.
 * Prisma jest mockowane: weryfikujemy, że store ZAWSZE przekazuje tenantId+pluginId
 * w warunku where (izolacja multi-tenant) oraz poprawnie mapuje wynik.
 */
function makePrisma() {
  return {
    pluginKv: {
      findUnique: vi.fn(),
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  }
}

describe('PluginKvStore', () => {
  let prisma: ReturnType<typeof makePrisma>
  let store: PluginKvStore

  beforeEach(() => {
    prisma = makePrisma()
    store = new PluginKvStore(prisma as never)
  })

  it('get scopuje po (tenantId, pluginId, key) i zwraca wartość', async () => {
    prisma.pluginKv.findUnique.mockResolvedValue({ value: { n: 5 } })
    const val = await store.get('t1', 'hello-danaco', 'counter')
    expect(prisma.pluginKv.findUnique).toHaveBeenCalledWith({
      where: { tenantId_pluginId_key: { tenantId: 't1', pluginId: 'hello-danaco', key: 'counter' } },
      select: { value: true },
    })
    expect(val).toEqual({ n: 5 })
  })

  it('get zwraca undefined gdy klucz nie istnieje', async () => {
    prisma.pluginKv.findUnique.mockResolvedValue(null)
    const val = await store.get('t1', 'hello-danaco', 'brak')
    expect(val).toBeUndefined()
  })

  it('set robi upsert z poprawnym kluczem złożonym', async () => {
    await store.set('t1', 'hello-danaco', 'counter', 7)
    expect(prisma.pluginKv.upsert).toHaveBeenCalledWith({
      where: { tenantId_pluginId_key: { tenantId: 't1', pluginId: 'hello-danaco', key: 'counter' } },
      create: { tenantId: 't1', pluginId: 'hello-danaco', key: 'counter', value: 7 },
      update: { value: 7 },
    })
  })

  it('set normalizuje undefined do null (Json nie przyjmuje undefined)', async () => {
    await store.set('t1', 'p', 'k', undefined)
    const arg = prisma.pluginKv.upsert.mock.calls[0][0]
    expect(arg.create.value).toBeNull()
    expect(arg.update.value).toBeNull()
  })

  it('delete jest scopowane i idempotentne (deleteMany)', async () => {
    await store.delete('t1', 'hello-danaco', 'counter')
    expect(prisma.pluginKv.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', pluginId: 'hello-danaco', key: 'counter' },
    })
  })

  it('keys listuje klucze w przestrzeni (tenantId, pluginId)', async () => {
    prisma.pluginKv.findMany.mockResolvedValue([{ key: 'a' }, { key: 'b' }])
    const keys = await store.keys('t1', 'p')
    expect(prisma.pluginKv.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', pluginId: 'p' },
      select: { key: true },
      orderBy: { key: 'asc' },
    })
    expect(keys).toEqual(['a', 'b'])
  })

  it('różne tenanty NIE współdzielą przestrzeni (warunek where różni się tenantId)', async () => {
    prisma.pluginKv.findUnique.mockResolvedValue(null)
    await store.get('t1', 'p', 'k')
    await store.get('t2', 'p', 'k')
    const t1Arg = prisma.pluginKv.findUnique.mock.calls[0][0].where.tenantId_pluginId_key.tenantId
    const t2Arg = prisma.pluginKv.findUnique.mock.calls[1][0].where.tenantId_pluginId_key.tenantId
    expect(t1Arg).toBe('t1')
    expect(t2Arg).toBe('t2')
  })
})
