// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Wtyczka 'hello-danaco' — minimalny przykład użycia @danaco-aio/plugin-sdk.
 *
 * Demonstruje:
 *  - deklarację przez `definePlugin(manifest, factory)`,
 *  - bezpieczne użycie host API za strażnikiem zdolności (`requireCapability`),
 *  - magazyn KV per-tenant (capability 'storage.kv').
 *
 * Eksport domyślny to `PluginDefinition`, który host rejestruje per-tenant.
 */
import { definePlugin, requireCapability } from '@danaco-aio/plugin-sdk'
import type { PluginBackendHooks } from '@danaco-aio/plugin-sdk'
import { manifest } from './manifest.js'

/** Klucz licznika uruchomień w magazynie KV wtyczki (przestrzeń per-tenant). */
const ENABLE_COUNTER_KEY = 'hello:enableCount'

export default definePlugin(manifest, (ctx): PluginBackendHooks => {
  return {
    async onEnable() {
      // Magazyn KV jest wrażliwy — upewniamy się, że tenant przyznał zdolność.
      requireCapability(ctx, 'storage.kv')

      const previous = (await ctx.host.storage.get(ENABLE_COUNTER_KEY)) as
        | number
        | undefined
      const count = (typeof previous === 'number' ? previous : 0) + 1
      await ctx.host.storage.set(ENABLE_COUNTER_KEY, count)

      ctx.host.log(
        'info',
        `Wtyczka "hello-danaco" aktywowana dla tenanta ${ctx.tenantId} (uruchomienie #${count}).`,
      )
    },

    async onDisable() {
      ctx.host.log(
        'info',
        `Wtyczka "hello-danaco" wyłączona dla tenanta ${ctx.tenantId}.`,
      )
    },
  }
})

// Re-eksport manifestu — host może odczytać metadane bez instancjonowania wtyczki.
export { manifest }
