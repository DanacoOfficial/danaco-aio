// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy modułu Wtyczki / Rozszerzenia. Kształty zgodne z PluginsController/Service
 * na backendzie (/api/plugins/*). Reużywamy kontraktów @danaco-aio/contracts.
 */
import type {
  PluginCapability,
  PluginManifest,
  PluginState,
  PluginSurfaceZone,
} from '@danaco-aio/contracts'

export type { PluginCapability, PluginManifest, PluginState, PluginSurfaceZone }

/** Stan widoku wtyczki (zainstalowana lub dostępna). */
export type PluginViewState = PluginState | 'available'

/** Publiczny widok wtyczki zwracany przez /api/plugins. */
export interface PluginView {
  id: string
  manifest: PluginManifest
  installed: boolean
  state: PluginViewState
  grantedCapabilities: PluginCapability[]
}

export interface ListPluginsResponse {
  plugins: PluginView[]
}

/** Powierzchnia UI wtyczki (do osadzenia/nawigacji). */
export interface PluginSurface {
  zone: PluginSurfaceZone
  entry: string
  title?: string
  icon?: string
}

export interface SurfacesResponse {
  surfaces: PluginSurface[]
}
