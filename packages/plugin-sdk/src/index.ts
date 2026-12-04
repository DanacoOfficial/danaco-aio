// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * @danaco-aio/plugin-sdk — zestaw narzędzi do pisania wtyczek Danaco AiO.
 *
 * SDK stoi NA kontraktach platformy (@danaco-aio/contracts) i dostarcza:
 *  - `definePlugin(manifest, factory)` — kanoniczna deklaracja wtyczki,
 *  - typy hooka backendu (`PluginBackendHooks`, `PluginFactory`, `PluginContext`),
 *  - typy/pomocniki powierzchni UI (`PluginSurface`, `listSurfaces`),
 *  - strażniki zdolności (`hasCapability`, `isGranted`, `requireCapability`),
 *  - walidator manifestu (`validateManifest`).
 *
 * Autor wtyczki importuje wszystko z tego pakietu, nie sięgając bezpośrednio do kontraktów.
 */

export { definePlugin, validateManifest, PluginManifestError } from './define-plugin.js'
export {
  hasCapability,
  isGranted,
  requireCapability,
  listSurfaces,
} from './helpers.js'

export type {
  PluginManifest,
  PluginCapability,
  PluginHostApi,
  PluginSurfaceZone,
  PluginId,
  PluginState,
  InstalledPlugin,
  PluginContext,
  PluginBackendHooks,
  PluginFactory,
  PluginDefinition,
  PluginSurface,
} from './types.js'
