// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Logger } from '@nestjs/common'
import type {
  PluginCapability,
  PluginHostApi,
  PluginManifest,
} from '@danaco-aio/contracts'
import type { PluginKvStore } from './kv.store.js'

/**
 * Host wtyczek (runtime). Tu implementujemy kontrakt `PluginHostApi`
 * (packages/contracts/src/plugin.ts) wystawiany wtyczce w czasie wykonania.
 *
 * Zasady bezpieczeństwa:
 *  - storage.kv  — scopowane po (tenantId, pluginId) przez PluginKvStore.
 *  - http.fetch  — egzekwuje allowlistę hostów z manifestu (allowedHosts) ORAZ
 *                  wymaga przyznanej zdolności 'http.outbound'.
 *  - storage/http — wrażliwe; sprawdzamy, czy tenant FAKTYCZNIE przyznał zdolność
 *                   (grantedCapabilities), niezależnie od strażników w samej wtyczce.
 *  - events      — prosty, izolowany per-instancja emitter (bez wycieku między wtyczkami).
 *  - log         — przez Logger Nest, z prefiksem identyfikującym wtyczkę i tenanta.
 *
 * TODO (sandbox third-party): obecnie wtyczki first-party są zaufane i wykonują się
 * w procesie hosta. Dla wtyczek 'third-party' host musi je izolować (osobny worker/
 * vm/isolate, limity CPU/pamięci, brak dostępu do require/fs/net poza tym API).
 * Tego NIE wolno robić in-process — to świadomy dług na kolejną fazę.
 */

export interface HostEnv {
  readonly tenantId: string
  readonly manifest: PluginManifest
  readonly grantedCapabilities: PluginCapability[]
  readonly kv: PluginKvStore
  readonly logger: Logger
}

/** Błąd egzekwowania zdolności/allowlisty — nieujawniający szczegółów klientowi. */
export class PluginCapabilityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PluginCapabilityError'
  }
}

/**
 * BRAMA BEZPIECZEŃSTWA (audyt R5): dopóki NIE istnieje sandbox izolujący wykonanie
 * (worker_threads/isolate — patrz docs/PLUGIN-SANDBOX.md), wolno wykonywać in-process
 * WYŁĄCZNIE wtyczki `trust: 'first-party'` (zaufane, dostarczane z platformą). Wtyczka
 * third-party uruchomiona in-process miałaby pełny dostęp do require/fs/net poza host API
 * — dlatego jest twardo blokowana do czasu wdrożenia sandboxa.
 */
export function isInProcessExecutionAllowed(manifest: Pick<PluginManifest, 'trust'>): boolean {
  return manifest.trust === 'first-party'
}

/** Normalizuje host z URL do porównania z allowlistą (lowercase, bez portu). */
export function hostnameOf(url: string): string {
  return new URL(url).hostname.toLowerCase()
}

/**
 * Czy `hostname` jest dopuszczony przez allowlistę. Dopasowanie:
 *  - dokładne (api.danaco.pl === api.danaco.pl),
 *  - sufiks domeny przy wpisie z kropką wiodącą ('.danaco.pl' dopuszcza a.b.danaco.pl).
 * Brak allowlisty => brak dozwolonych hostów (domyślnie odmowa).
 */
export function isHostAllowed(hostname: string, allowedHosts?: string[]): boolean {
  if (!allowedHosts || allowedHosts.length === 0) return false
  const h = hostname.toLowerCase()
  for (const raw of allowedHosts) {
    const entry = raw.trim().toLowerCase()
    if (!entry) continue
    if (entry.startsWith('.')) {
      if (h === entry.slice(1) || h.endsWith(entry)) return true
    } else if (h === entry) {
      return true
    }
  }
  return false
}

/** Prosty emitter zdarzeń ograniczony do jednej instancji hosta (per wtyczka+tenant). */
class PluginEventBus {
  private readonly handlers = new Map<string, Array<(p: unknown) => void>>()
  constructor(private readonly onError: (type: string, err: unknown) => void) {}

  emit(type: string, payload: unknown): void {
    const list = this.handlers.get(type)
    if (!list) return
    for (const cb of [...list]) {
      try {
        cb(payload)
      } catch (err) {
        // Błąd jednego subskrybenta nie może wywrócić emisji ani hosta.
        this.onError(type, err)
      }
    }
  }

  on(type: string, cb: (p: unknown) => void): void {
    const list = this.handlers.get(type)
    if (list) list.push(cb)
    else this.handlers.set(type, [cb])
  }
}

/**
 * Buduje instancję PluginHostApi dla konkretnej pary (wtyczka, tenant).
 * Zwracane API jest tym, co host wstrzykuje do fabryki wtyczki (PluginContext.host).
 */
export function buildHostApi(env: HostEnv): PluginHostApi {
  const { tenantId, manifest, grantedCapabilities, kv, logger } = env
  const pluginId = manifest.id
  const tag = `[plugin:${pluginId}][tenant:${tenantId}]`

  const requireGranted = (cap: PluginCapability): void => {
    if (!grantedCapabilities.includes(cap)) {
      throw new PluginCapabilityError(
        `Wtyczka "${pluginId}" nie ma przyznanej zdolności "${cap}"`,
      )
    }
  }

  const bus = new PluginEventBus((type, err) => {
    logger.warn(`${tag} błąd handlera zdarzenia "${type}": ${String(err)}`)
  })

  return {
    tenantId,

    storage: {
      async get(key: string) {
        requireGranted('storage.kv')
        return kv.get(tenantId, pluginId, key)
      },
      async set(key: string, value: unknown) {
        requireGranted('storage.kv')
        await kv.set(tenantId, pluginId, key, value)
      },
      async delete(key: string) {
        requireGranted('storage.kv')
        await kv.delete(tenantId, pluginId, key)
      },
    },

    http: {
      async fetch(url: string, init?: unknown) {
        requireGranted('http.outbound')
        let hostname: string
        try {
          hostname = hostnameOf(url)
        } catch {
          throw new PluginCapabilityError(`Nieprawidłowy URL w http.fetch: ${url}`)
        }
        if (!isHostAllowed(hostname, manifest.allowedHosts)) {
          throw new PluginCapabilityError(
            `Host "${hostname}" spoza allowlisty wtyczki "${pluginId}"`,
          )
        }
        // Node 18+/22 ma globalny fetch (undici). Przekazujemy tylko bezpieczne init.
        const res = await fetch(url, (init as RequestInit) ?? undefined)
        return res
      },
    },

    events: {
      emit(type: string, payload: unknown) {
        bus.emit(type, payload)
      },
      on(type: string, cb: (p: unknown) => void) {
        // Subskrypcja zdarzeń wymaga zgody tenanta.
        requireGranted('events.subscribe')
        bus.on(type, cb)
      },
    },

    log(level: 'info' | 'warn' | 'error', msg: string, meta?: unknown) {
      const line = meta === undefined ? `${tag} ${msg}` : `${tag} ${msg} ${safeMeta(meta)}`
      if (level === 'error') logger.error(line)
      else if (level === 'warn') logger.warn(line)
      else logger.log(line)
    },
  }
}

/** Bezpieczna serializacja meta do logu (nie wywala się na cyklach). */
function safeMeta(meta: unknown): string {
  try {
    return JSON.stringify(meta)
  } catch {
    return String(meta)
  }
}
