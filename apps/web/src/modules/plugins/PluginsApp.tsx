// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * PluginsApp — zarządzanie wtyczkami: lista (zainstalowane + dostępne), instalacja,
 * włączanie/wyłączanie oraz podgląd powierzchni wybranej wtyczki.
 *
 * Dane przez React Query (AbortController). Stan widoku lokalny: wtyczka, której
 * powierzchnię oglądamy, oraz id wtyczki w trakcie operacji (busy). Błędy mutacji
 * pokazujemy jako alert (bezpieczny komunikat z errorMessage).
 *
 * Spina wyłącznie komponenty modułu — pliki w apps/web/src/modules/plugins/.
 */
import { useMemo, useState } from 'react'
import './plugins.css'
import { errorMessage } from '../../lib/api'
import { PluginCard } from './PluginCard'
import { PluginSurfaceView } from './PluginSurfaceView'
import {
  useDisablePlugin,
  useEnablePlugin,
  useInstallPlugin,
  usePlugins,
} from './hooks'
import type { PluginView } from './types'

function hasUiSurface(p: PluginView): boolean {
  return (
    p.manifest.capabilities.includes('ui.surface') ||
    (p.manifest.surfaces?.length ?? 0) > 0
  )
}

export function PluginsApp() {
  const pluginsQ = usePlugins()
  const plugins = useMemo(() => pluginsQ.data ?? [], [pluginsQ.data])

  const [surfaceId, setSurfaceId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const install = useInstallPlugin()
  const enable = useEnablePlugin()
  const disable = useDisablePlugin()

  const surfacePlugin = useMemo(
    () => plugins.find((p) => p.id === surfaceId) ?? null,
    [plugins, surfaceId],
  )

  async function run(id: string, op: (id: string) => Promise<unknown>) {
    setError(null)
    setBusyId(id)
    try {
      await op(id)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="pl-root">
      <header className="pl-header">
        <h1 className="pl-header__title">Rozszerzenia</h1>
        <p className="pl-header__subtitle">
          Zarządzaj wtyczkami platformy: instaluj, włączaj i wyłączaj. Wtyczki Danaco są zaufane;
          rozszerzenia zewnętrzne działają w ograniczonym środowisku.
        </p>
      </header>

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      {surfacePlugin && (
        <PluginSurfaceView plugin={surfacePlugin} onClose={() => setSurfaceId(null)} />
      )}

      {pluginsQ.isLoading && (
        <p className="pl-empty" role="status">
          <span className="pl-spinner" aria-hidden="true" /> Wczytywanie wtyczek…
        </p>
      )}

      {pluginsQ.isError && (
        <div className="alert alert--error" role="alert">
          Nie udało się wczytać listy wtyczek. Spróbuj odświeżyć.
        </div>
      )}

      {!pluginsQ.isLoading && !pluginsQ.isError && plugins.length === 0 && (
        <p className="pl-empty">Brak dostępnych wtyczek.</p>
      )}

      {plugins.length > 0 && (
        <div className="pl-grid">
          {plugins.map((p) => (
            <PluginCard
              key={p.id}
              plugin={p}
              busy={busyId === p.id}
              hasSurface={hasUiSurface(p)}
              onInstall={(id) => void run(id, install.mutateAsync)}
              onEnable={(id) => void run(id, enable.mutateAsync)}
              onDisable={(id) => void run(id, disable.mutateAsync)}
              onShowSurface={(id) => setSurfaceId(id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
