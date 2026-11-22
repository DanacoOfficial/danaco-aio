// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi } from 'vitest'
import { QueueService } from './queue.service.js'
import type { AppConfig } from '../core/config.service.js'

/**
 * Testy zachowania graceful QueueService gdy Redis jest niedostępny.
 * Nie odpalamy realnego Redisa — sprawdzamy, że brak połączenia nie wywraca
 * producenta i że kolejkowanie zwraca false zamiast rzucać.
 */

function makeCfg(redisUrl = 'redis://127.0.0.1:6399'): AppConfig {
  return { redisUrl } as unknown as AppConfig
}

describe('QueueService — graceful gdy Redis niedostępny', () => {
  it('isAvailable() jest false dopóki onModuleInit nie połączy', () => {
    const q = new QueueService(makeCfg())
    expect(q.isAvailable()).toBe(false)
  })

  it('enqueueScheduledSend zwraca false (nie rzuca) gdy kolejka niedostępna', async () => {
    const q = new QueueService(makeCfg())
    const ok = await q.enqueueScheduledSend('m1', 't1', new Date())
    expect(ok).toBe(false)
  })

  it('cancelScheduledSend nie rzuca gdy kolejka niedostępna', async () => {
    const q = new QueueService(makeCfg())
    await expect(q.cancelScheduledSend('m1')).resolves.toBeUndefined()
  })

  it('onModuleInit loguje i nie rzuca gdy połączenie Redis zawodzi', async () => {
    const q = new QueueService(makeCfg('redis://127.0.0.1:1'))
    const warn = vi.spyOn((q as unknown as { logger: { warn: () => void } }).logger, 'warn').mockImplementation(() => {})
    await expect(q.onModuleInit()).resolves.toBeUndefined()
    expect(q.isAvailable()).toBe(false)
    warn.mockRestore()
    await q.onModuleDestroy()
  })
})
