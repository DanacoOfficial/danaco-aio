// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu Wtyczki.
 * - pluginKeys: spójne klucze zapytań,
 * - usePlugins: lista wtyczek (zainstalowane + dostępne),
 * - useSurfaces: powierzchnie UI wybranej wtyczki,
 * - mutacje install/enable/disable — po sukcesie podmieniają wpis na liście
 *   i unieważniają listę (spójność stanu).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { pluginsApi } from './pluginsApi'
import type { ListPluginsResponse, PluginView } from './types'

export const pluginKeys = {
  all: ['plugins'] as const,
  list: ['plugins', 'list'] as const,
  surfaces: (id: string) => ['plugins', 'surfaces', id] as const,
}

export function usePlugins() {
  return useQuery({
    queryKey: pluginKeys.list,
    queryFn: ({ signal }) => pluginsApi.list(signal).then((r) => r.plugins),
    staleTime: 30_000,
  })
}

export function useSurfaces(id: string | null) {
  return useQuery({
    queryKey: id ? pluginKeys.surfaces(id) : ['plugins', 'surfaces', 'none'],
    queryFn: ({ signal }) => pluginsApi.surfaces(id as string, signal).then((r) => r.surfaces),
    enabled: !!id,
    staleTime: 60_000,
  })
}

/** Wspólne wstawienie zaktualizowanego widoku wtyczki do cache listy. */
function usePatchListEntry() {
  const qc = useQueryClient()
  return (view: PluginView) => {
    qc.setQueryData<PluginView[]>(pluginKeys.list, (prev) => {
      if (!prev) return prev
      const idx = prev.findIndex((p) => p.id === view.id)
      if (idx === -1) return [...prev, view]
      const next = prev.slice()
      next[idx] = view
      return next
    })
    void qc.invalidateQueries({ queryKey: pluginKeys.list })
  }
}

export function useInstallPlugin() {
  const patch = usePatchListEntry()
  return useMutation({
    mutationFn: (id: string) => pluginsApi.install(id),
    onSuccess: patch,
  })
}

export function useEnablePlugin() {
  const patch = usePatchListEntry()
  return useMutation({
    mutationFn: (id: string) => pluginsApi.enable(id),
    onSuccess: patch,
  })
}

export function useDisablePlugin() {
  const patch = usePatchListEntry()
  return useMutation({
    mutationFn: (id: string) => pluginsApi.disable(id),
    onSuccess: patch,
  })
}

export type { ListPluginsResponse }
