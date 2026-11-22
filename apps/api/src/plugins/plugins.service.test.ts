// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import type { AuthContext } from '../tenancy/types.js'

/**
 * Testy PluginsService — flow instalacji/włączania/wyłączania + lista i scoping.
 *
 * Mockujemy:
 *  - PrismaService (tylko installedPlugin) — weryfikacja scopingu po tenantId,
 *  - PluginKvStore — in-memory, by realnie sprawdzić zapis KV przez host w onEnable,
 *  - pakiet @danaco-aio/example-plugin — definicja wtyczki z onEnable piszącym do KV.
 */

// Wtyczka testowa: onEnable zapisuje licznik w KV (realne użycie host API).
const onEnableSpy = vi.fn()
const onDisableSpy = vi.fn()

vi.mock('@danaco-aio/example-plugin', () => ({
  default: {
    manifest: {
      id: 'hello-danaco',
      name: 'Witaj, Danaco',
      version: '0.1.0',
      publisher: 'Danaco Group',
      description: 'test',
      trust: 'first-party',
      capabilities: ['ui.surface', 'storage.kv'],
      surfaces: [{ zone: 'module', entry: './ui/HelloPanel', title: 'Witaj', icon: 'sparkles' }],
    },
    factory: (ctx: any) => ({
      async onEnable() {
        onEnableSpy(ctx.tenantId, ctx.grantedCapabilities)
        const prev = (await ctx.host.storage.get('hello:enableCount')) as number | undefined
        await ctx.host.storage.set('hello:enableCount', (typeof prev === 'number' ? prev : 0) + 1)
      },
      async onDisable() {
        onDisableSpy(ctx.tenantId)
      },
    }),
  },
}))

// Import PO vi.mock (hoisting vi.mock zapewnia zamockowany moduł).
const { PluginsService } = await import('./plugins.service.js')
const { PluginKvStore } = await import('./kv.store.js')

const auth: AuthContext = {
  tenantId: 't1',
  userId: 'u1',
  role: 'owner',
  permissions: ['plugins.manage'],
}

/** Mock PrismaService.installedPlugin z prostym stanem w pamięci (per test). */
function makePrisma() {
  const rows: any[] = []
  const find = (tenantId: string, pluginId: string) =>
    rows.find((r) => r.tenantId === tenantId && r.pluginId === pluginId)
  return {
    _rows: rows,
    installedPlugin: {
      findMany: vi.fn(async ({ where }: any) =>
        rows.filter((r) => r.tenantId === where.tenantId),
      ),
      findUnique: vi.fn(async ({ where }: any) => {
        const { tenantId, pluginId } = where.tenantId_pluginId
        return find(tenantId, pluginId) ?? null
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { installedAt: new Date(), ...data }
        rows.push(row)
        return row
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const { tenantId, pluginId } = where.tenantId_pluginId
        const row = find(tenantId, pluginId)
        Object.assign(row, data)
        return row
      }),
    },
  }
}

/** Mock PluginKvStore in-memory, scopowany po (tenantId, pluginId, key). */
function makeKv() {
  const store = new Map<string, unknown>()
  const k = (t: string, p: string, key: string) => `${t}|${p}|${key}`
  return {
    store,
    get: vi.fn(async (t: string, p: string, key: string) => store.get(k(t, p, key))),
    set: vi.fn(async (t: string, p: string, key: string, v: unknown) => {
      store.set(k(t, p, key), v)
    }),
    delete: vi.fn(async (t: string, p: string, key: string) => {
      store.delete(k(t, p, key))
    }),
    keys: vi.fn(async () => [] as string[]),
  }
}

describe('PluginsService', () => {
  let prisma: ReturnType<typeof makePrisma>
  let kv: ReturnType<typeof makeKv>
  let svc: InstanceType<typeof PluginsService>

  beforeEach(() => {
    onEnableSpy.mockClear()
    onDisableSpy.mockClear()
    prisma = makePrisma()
    kv = makeKv()
    svc = new PluginsService(prisma as never, kv as unknown as InstanceType<typeof PluginKvStore>)
  })

  it('list: bez instalacji pokazuje wtyczkę first-party jako available', async () => {
    const { plugins } = await svc.list(auth)
    expect(plugins).toHaveLength(1)
    expect(plugins[0]).toMatchObject({ id: 'hello-danaco', installed: false, state: 'available' })
  })

  it('install: tworzy rekord ze stanem installed i pełnymi przyznanymi zdolnościami', async () => {
    const view = await svc.install(auth, 'hello-danaco')
    expect(view).toMatchObject({ id: 'hello-danaco', installed: true, state: 'installed' })
    expect(view.grantedCapabilities).toEqual(['ui.surface', 'storage.kv'])
    expect(prisma.installedPlugin.create).toHaveBeenCalledTimes(1)
    const created = prisma.installedPlugin.create.mock.calls[0][0].data
    expect(created.tenantId).toBe('t1') // scoping
  })

  it('install: odrzuca nieznaną wtyczkę (NotFound)', async () => {
    await expect(svc.install(auth, 'nieistnieje')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('install: odrzuca podwójną instalację (BadRequest)', async () => {
    await svc.install(auth, 'hello-danaco')
    await expect(svc.install(auth, 'hello-danaco')).rejects.toBeInstanceOf(BadRequestException)
  })

  it('enable: woła onEnable wtyczki i realnie zapisuje licznik w KV (przez host)', async () => {
    await svc.install(auth, 'hello-danaco')
    const view = await svc.enable(auth, 'hello-danaco')
    expect(view.state).toBe('enabled')
    expect(onEnableSpy).toHaveBeenCalledWith('t1', ['ui.surface', 'storage.kv'])
    // KV scopowane po (t1, hello-danaco)
    expect(kv.set).toHaveBeenCalledWith('t1', 'hello-danaco', 'hello:enableCount', 1)
    expect(kv.store.get('t1|hello-danaco|hello:enableCount')).toBe(1)
  })

  it('enable: licznik rośnie przy kolejnym włączeniu (odczyt+zapis KV)', async () => {
    await svc.install(auth, 'hello-danaco')
    await svc.enable(auth, 'hello-danaco')
    await svc.enable(auth, 'hello-danaco')
    expect(kv.store.get('t1|hello-danaco|hello:enableCount')).toBe(2)
  })

  it('enable: nieinstalowana wtyczka => NotFound', async () => {
    await expect(svc.enable(auth, 'hello-danaco')).rejects.toBeInstanceOf(NotFoundException)
  })

  it('disable: woła onDisable i ustawia stan disabled', async () => {
    await svc.install(auth, 'hello-danaco')
    await svc.enable(auth, 'hello-danaco')
    const view = await svc.disable(auth, 'hello-danaco')
    expect(view.state).toBe('disabled')
    expect(onDisableSpy).toHaveBeenCalledWith('t1')
  })

  it('surfaces: zwraca powierzchnie UI z manifestu katalogu first-party', async () => {
    // Niezainstalowana => manifest z katalogu (EXAMPLE_PLUGIN_MANIFEST w serwisie).
    const { surfaces } = await svc.surfaces(auth, 'hello-danaco')
    expect(surfaces).toEqual([
      { zone: 'module', entry: './ui/HelloPanel', title: 'Witaj, Danaco', icon: 'sparkles' },
    ])
  })

  it('scoping: tenant t2 nie widzi instalacji t1', async () => {
    await svc.install(auth, 'hello-danaco')
    const other: AuthContext = { ...auth, tenantId: 't2', userId: 'u2' }
    const { plugins } = await svc.list(other)
    expect(plugins[0]).toMatchObject({ installed: false, state: 'available' })
  })
})
