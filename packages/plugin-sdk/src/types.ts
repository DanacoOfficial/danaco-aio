// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy SDK wtyczek — cienka warstwa nad @danaco-aio/contracts.
 * SDK NIE wprowadza własnych definicji manifestu/host-api; ponownie używa kontraktów
 * platformy, dzięki czemu wtyczka i host trzymają się tej samej, stabilnej granicy.
 */
import type {
  PluginManifest,
  PluginCapability,
  PluginHostApi,
  PluginSurfaceZone,
} from '@danaco-aio/contracts'

// Re-eksport kontraktów, by autorzy wtyczek importowali wszystko z jednego miejsca (SDK).
export type {
  PluginManifest,
  PluginCapability,
  PluginHostApi,
  PluginSurfaceZone,
  PluginId,
  PluginState,
  InstalledPlugin,
} from '@danaco-aio/contracts'

/**
 * Kontekst przekazywany do fabryki wtyczki w czasie rejestracji backendu.
 * Host wstrzykuje tu już rozwiązane API oraz listę faktycznie przyznanych zdolności
 * (mogą być węższe niż żądane w manifeście — tenant mógł nie zgodzić się na wszystko).
 */
export interface PluginContext {
  readonly host: PluginHostApi
  readonly tenantId: string
  /** Zdolności faktycznie przyznane przez tenanta (podzbiór manifest.capabilities). */
  readonly grantedCapabilities: PluginCapability[]
}

/**
 * Hook backendu wtyczki — zwracany przez fabrykę.
 * Wszystkie metody opcjonalne; host woła te, które wtyczka dostarcza.
 */
export interface PluginBackendHooks {
  /** Wołane raz, gdy host aktywuje wtyczkę dla tenanta. */
  onEnable?(): Promise<void> | void
  /** Wołane, gdy host wyłącza/odinstalowuje wtyczkę dla tenanta. */
  onDisable?(): Promise<void> | void
  /**
   * Subskrypcje zdarzeń platformy (wymaga capability 'events.subscribe').
   * Klucz = typ zdarzenia, wartość = handler.
   */
  onEvent?: Record<string, (payload: unknown) => Promise<void> | void>
}

/**
 * Fabryka wtyczki — czysta funkcja otrzymująca kontekst wykonania i zwracająca hooki.
 * Nie wykonuje efektów ubocznych w trakcie tworzenia (efekty w onEnable/onEvent).
 */
export type PluginFactory = (ctx: PluginContext) => PluginBackendHooks | Promise<PluginBackendHooks>

/**
 * Definicja wtyczki gotowa do rejestracji przez host: niezmienny manifest + fabryka.
 * Wynik wywołania `definePlugin`.
 */
export interface PluginDefinition {
  readonly manifest: PluginManifest
  readonly factory: PluginFactory
}

/**
 * Opis powierzchni UI wtyczki — typ pomocniczy dla strony frontu/powłoki.
 * Lustro pola `surfaces[]` z manifestu, w wygodniejszej do iteracji formie.
 */
export interface PluginSurface {
  zone: PluginSurfaceZone
  /** Punkt wejścia UI (ścieżka modułu/komponentu ładowanego leniwie przez powłokę). */
  entry: string
  title?: string
  icon?: string
}
