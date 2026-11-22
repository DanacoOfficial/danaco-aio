// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API wtyczek (/api/plugins/*). Cienki klient src/lib/api.ts
 * (credentials include, typowane błędy ApiClientError). Każde wywołanie przyjmuje
 * opcjonalny AbortSignal.
 *
 * Trasy backendu (PluginsController):
 *   GET  /api/plugins                 -> { plugins }
 *   GET  /api/plugins/:id/surfaces    -> { surfaces }
 *   POST /api/plugins/:id/install     -> PluginView   (wymaga 'plugins.manage')
 *   POST /api/plugins/:id/enable      -> PluginView   (wymaga 'plugins.manage')
 *   POST /api/plugins/:id/disable     -> PluginView   (wymaga 'plugins.manage')
 */
import { api } from '../../lib/api'
import type { ListPluginsResponse, PluginView, SurfacesResponse } from './types'

export const pluginsApi = {
  list: (signal?: AbortSignal) => api.get<ListPluginsResponse>('/plugins', signal),

  surfaces: (id: string, signal?: AbortSignal) =>
    api.get<SurfacesResponse>(`/plugins/${encodeURIComponent(id)}/surfaces`, signal),

  install: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${encodeURIComponent(id)}/install`, undefined, signal),

  enable: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${encodeURIComponent(id)}/enable`, undefined, signal),

  disable: (id: string, signal?: AbortSignal) =>
    api.post<PluginView>(`/plugins/${encodeURIComponent(id)}/disable`, undefined, signal),
}
