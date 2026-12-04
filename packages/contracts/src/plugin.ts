// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Kontrakt platformy wtyczek/rozszerzeń (własnych i zewnętrznych).
 * Wtyczka może dostarczać: powierzchnię UI (panel/widok), endpointy backendu (przez host),
 * konektory kanałów, zadania w tle. Wszystko za modelem uprawnień (capabilities).
 */

export type PluginId = string

/** Zdolności, o które wtyczka prosi — host wymusza zgodę tenanta. */
export type PluginCapability =
  | 'ui.surface'           // renderuje panel/widok w powłoce
  | 'http.outbound'        // wychodzące wywołania HTTP (allowlista hostów)
  | 'mail.read'
  | 'mail.send'
  | 'storage.kv'           // własny magazyn klucz-wartość (per-tenant)
  | 'jobs.schedule'        // zadania w tle
  | 'events.subscribe'     // nasłuch zdarzeń platformy
  | 'ai.invoke'            // dostęp do warstwy AI

export type PluginSurfaceZone = 'module' | 'sidebar' | 'reading-pane' | 'compose' | 'settings'

export interface PluginManifest {
  id: PluginId
  name: string
  version: string
  publisher: string
  description: string
  /** 'first-party' = Danaco; 'third-party' = zewnętrzne (silniejszy sandbox). */
  trust: 'first-party' | 'third-party'
  capabilities: PluginCapability[]
  /** Gdzie w powłoce wtyczka się osadza (jeśli ui.surface). */
  surfaces?: { zone: PluginSurfaceZone; entry: string; title?: string; icon?: string }[]
  /** Allowlista hostów dla http.outbound. */
  allowedHosts?: string[]
  /** Punkt wejścia backendu (ścieżka do modułu hosta), jeśli dotyczy. */
  backendEntry?: string
  minPlatformVersion?: string
}

export type PluginState = 'installed' | 'enabled' | 'disabled' | 'error'

export interface InstalledPlugin {
  manifest: PluginManifest
  state: PluginState
  tenantId: string
  installedAt: string
  grantedCapabilities: PluginCapability[]
}

/** Interfejs, który host wystawia wtyczce w czasie wykonania (server-side). */
export interface PluginHostApi {
  readonly tenantId: string
  storage: {
    get(key: string): Promise<unknown>
    set(key: string, value: unknown): Promise<void>
    delete(key: string): Promise<void>
  }
  http: { fetch(url: string, init?: unknown): Promise<unknown> } // egzekwuje allowedHosts
  events: { emit(type: string, payload: unknown): void; on(type: string, cb: (p: unknown) => void): void }
  log: (level: 'info' | 'warn' | 'error', msg: string, meta?: unknown) => void
}
