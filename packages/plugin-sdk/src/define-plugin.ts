// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * `definePlugin` — kanoniczny sposób deklarowania wtyczki Danaco AiO.
 * Waliduje manifest (kształt + spójność zdolności i powierzchni) i zwraca
 * niezmienną definicję, którą host rejestruje w czasie wykonania.
 */
import type {
  PluginManifest,
  PluginCapability,
} from '@danaco-aio/contracts'
import type { PluginDefinition, PluginFactory } from './types.js'

/** Pełny zbiór znanych zdolności — do walidacji manifestu. */
const KNOWN_CAPABILITIES: readonly PluginCapability[] = [
  'ui.surface',
  'http.outbound',
  'mail.read',
  'mail.send',
  'storage.kv',
  'jobs.schedule',
  'events.subscribe',
  'ai.invoke',
]

/** Błąd walidacji manifestu — rzucany w czasie budowania/ładowania wtyczki. */
export class PluginManifestError extends Error {
  constructor(message: string) {
    super(`Nieprawidłowy manifest wtyczki: ${message}`)
    this.name = 'PluginManifestError'
  }
}

/**
 * Waliduje manifest wtyczki. Zwraca ten sam obiekt (zawężony typ) lub rzuca
 * `PluginManifestError`. Sprawdza pola wymagane oraz spójność:
 *  - nieznane zdolności są odrzucane,
 *  - powierzchnie UI wymagają zdolności 'ui.surface',
 *  - allowedHosts wymaga 'http.outbound'.
 */
export function validateManifest(manifest: PluginManifest): PluginManifest {
  if (!manifest || typeof manifest !== 'object') {
    throw new PluginManifestError('manifest musi być obiektem')
  }
  const required: (keyof PluginManifest)[] = [
    'id',
    'name',
    'version',
    'publisher',
    'description',
    'trust',
    'capabilities',
  ]
  for (const field of required) {
    if (manifest[field] === undefined || manifest[field] === null) {
      throw new PluginManifestError(`brak wymaganego pola "${String(field)}"`)
    }
  }
  if (typeof manifest.id !== 'string' || manifest.id.trim() === '') {
    throw new PluginManifestError('pole "id" musi być niepustym tekstem')
  }
  if (manifest.trust !== 'first-party' && manifest.trust !== 'third-party') {
    throw new PluginManifestError('pole "trust" musi być "first-party" lub "third-party"')
  }
  if (!Array.isArray(manifest.capabilities)) {
    throw new PluginManifestError('pole "capabilities" musi być tablicą')
  }
  for (const cap of manifest.capabilities) {
    if (!KNOWN_CAPABILITIES.includes(cap)) {
      throw new PluginManifestError(`nieznana zdolność "${String(cap)}"`)
    }
  }
  // Spójność: powierzchnie UI wymagają zdolności 'ui.surface'.
  if (manifest.surfaces && manifest.surfaces.length > 0) {
    if (!manifest.capabilities.includes('ui.surface')) {
      throw new PluginManifestError(
        'deklaracja "surfaces" wymaga zdolności "ui.surface"',
      )
    }
    for (const surface of manifest.surfaces) {
      if (!surface.entry || typeof surface.entry !== 'string') {
        throw new PluginManifestError('każda powierzchnia musi mieć pole "entry"')
      }
    }
  }
  // Spójność: allowlista hostów wymaga zdolności 'http.outbound'.
  if (
    manifest.allowedHosts &&
    manifest.allowedHosts.length > 0 &&
    !manifest.capabilities.includes('http.outbound')
  ) {
    throw new PluginManifestError(
      'deklaracja "allowedHosts" wymaga zdolności "http.outbound"',
    )
  }
  return manifest
}

/**
 * Deklaruje wtyczkę: waliduje manifest i wiąże go z fabryką hooków backendu.
 * Wynik (`PluginDefinition`) jest tym, co eksportuje moduł wtyczki, a host
 * importuje i rejestruje per-tenant.
 *
 * @example
 *   export default definePlugin(manifest, (ctx) => ({
 *     async onEnable() { ctx.host.log('info', 'wtyczka aktywna') },
 *   }))
 */
export function definePlugin(
  manifest: PluginManifest,
  factory: PluginFactory,
): PluginDefinition {
  const validated = validateManifest(manifest)
  if (typeof factory !== 'function') {
    throw new PluginManifestError('fabryka wtyczki musi być funkcją')
  }
  // Zamrażamy manifest, by host i wtyczka dzieliły niezmienną deklarację.
  const frozen = Object.freeze({ ...validated })
  return Object.freeze({ manifest: frozen, factory })
}
