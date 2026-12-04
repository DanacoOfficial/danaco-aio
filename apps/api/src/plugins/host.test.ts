// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Logger } from '@nestjs/common'
import {
  buildHostApi,
  isHostAllowed,
  hostnameOf,
  isInProcessExecutionAllowed,
  PluginCapabilityError,
  type HostEnv,
} from './host.js'
import type { PluginManifest, PluginCapability } from '@danaco-aio/contracts'

const baseManifest: PluginManifest = {
  id: 'hello-danaco',
  name: 'Witaj',
  version: '0.1.0',
  publisher: 'Danaco',
  description: 'test',
  trust: 'first-party',
  capabilities: ['storage.kv', 'http.outbound', 'events.subscribe'],
  allowedHosts: ['api.danaco.pl', '.example.com'],
}

function makeKv() {
  return {
    get: vi.fn().mockResolvedValue('v'),
    set: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    keys: vi.fn().mockResolvedValue([]),
  }
}

function makeEnv(granted: PluginCapability[], over: Partial<HostEnv> = {}): {
  env: HostEnv
  kv: ReturnType<typeof makeKv>
} {
  const kv = makeKv()
  const logger = new Logger('test')
  vi.spyOn(logger, 'log').mockImplementation(() => undefined)
  vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
  vi.spyOn(logger, 'error').mockImplementation(() => undefined)
  const env: HostEnv = {
    tenantId: 't1',
    manifest: baseManifest,
    grantedCapabilities: granted,
    kv: kv as never,
    logger,
    ...over,
  }
  return { env, kv }
}

describe('isHostAllowed', () => {
  it('dopasowanie dokładne', () => {
    expect(isHostAllowed('api.danaco.pl', ['api.danaco.pl'])).toBe(true)
    expect(isHostAllowed('evil.pl', ['api.danaco.pl'])).toBe(false)
  })
  it('sufiks domeny przy kropce wiodącej', () => {
    expect(isHostAllowed('a.b.example.com', ['.example.com'])).toBe(true)
    expect(isHostAllowed('example.com', ['.example.com'])).toBe(true)
    expect(isHostAllowed('notexample.com', ['.example.com'])).toBe(false)
  })
  it('brak allowlisty => odmowa', () => {
    expect(isHostAllowed('api.danaco.pl', undefined)).toBe(false)
    expect(isHostAllowed('api.danaco.pl', [])).toBe(false)
  })
})

describe('hostnameOf', () => {
  it('wyciąga hostname (lowercase, bez portu)', () => {
    expect(hostnameOf('https://API.Danaco.pl:8443/x')).toBe('api.danaco.pl')
  })
})

describe('host API — egzekwowanie zdolności (capability check)', () => {
  it('storage.kv działa gdy zdolność przyznana', async () => {
    const { env, kv } = makeEnv(['storage.kv'])
    const host = buildHostApi(env)
    await host.storage.set('k', 1)
    await host.storage.get('k')
    expect(kv.set).toHaveBeenCalledWith('t1', 'hello-danaco', 'k', 1)
    expect(kv.get).toHaveBeenCalledWith('t1', 'hello-danaco', 'k')
  })

  it('storage.kv rzuca gdy zdolność NIE przyznana', async () => {
    const { env, kv } = makeEnv([]) // brak zgody
    const host = buildHostApi(env)
    await expect(host.storage.get('k')).rejects.toBeInstanceOf(PluginCapabilityError)
    await expect(host.storage.set('k', 1)).rejects.toBeInstanceOf(PluginCapabilityError)
    expect(kv.get).not.toHaveBeenCalled()
    expect(kv.set).not.toHaveBeenCalled()
  })

  it('http.fetch rzuca bez zdolności http.outbound', async () => {
    const { env } = makeEnv(['storage.kv'])
    const host = buildHostApi(env)
    await expect(host.http.fetch('https://api.danaco.pl/x')).rejects.toBeInstanceOf(
      PluginCapabilityError,
    )
  })

  it('http.fetch blokuje host spoza allowlisty', async () => {
    const { env } = makeEnv(['http.outbound'])
    const host = buildHostApi(env)
    await expect(host.http.fetch('https://evil.pl/x')).rejects.toBeInstanceOf(
      PluginCapabilityError,
    )
  })

  it('http.fetch dopuszcza host z allowlisty (wywołuje globalny fetch)', async () => {
    const { env } = makeEnv(['http.outbound'])
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const host = buildHostApi(env)
    const res = await host.http.fetch('https://api.danaco.pl/x')
    expect(fetchMock).toHaveBeenCalledWith('https://api.danaco.pl/x', undefined)
    expect(res).toEqual({ ok: true })
    vi.unstubAllGlobals()
  })

  it('events.on wymaga zdolności events.subscribe; emit dociera do subskrybenta', () => {
    const { env } = makeEnv(['events.subscribe'])
    const host = buildHostApi(env)
    const cb = vi.fn()
    host.events.on('mail.received', cb)
    host.events.emit('mail.received', { id: 1 })
    expect(cb).toHaveBeenCalledWith({ id: 1 })
  })

  it('events.on rzuca bez zdolności events.subscribe', () => {
    const { env } = makeEnv([])
    const host = buildHostApi(env)
    expect(() => host.events.on('x', () => undefined)).toThrow(PluginCapabilityError)
  })

  it('tenantId hosta jest scopowany', () => {
    const { env } = makeEnv(['storage.kv'])
    const host = buildHostApi(env)
    expect(host.tenantId).toBe('t1')
  })
})

describe('isInProcessExecutionAllowed (brama trust, R5)', () => {
  it('dopuszcza first-party', () => {
    expect(isInProcessExecutionAllowed({ trust: 'first-party' })).toBe(true)
  })
  it('blokuje third-party (brak sandboxa)', () => {
    expect(isInProcessExecutionAllowed({ trust: 'third-party' })).toBe(false)
  })
})
