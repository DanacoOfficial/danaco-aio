// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sekcja "Wtyczki / integracje" panelu admina.
 * Lista wtyczek (/api/plugins) z instalacją oraz włączaniem/wyłączaniem
 * (POST /:id/install, /enable, /disable). Wymaga uprawnienia 'plugins.manage'
 * po stronie backendu — błędy 403 prezentujemy jako toast.
 *
 * Dostępność: <button>, stany loading/empty/error, toasty.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi, type PluginView } from '../adminApi'
import { errorMessage } from '../../lib/api'
import { SectionState, useToast } from '../ui'

const PLUGINS_KEY = ['admin', 'plugins'] as const

export function PluginsSection() {
  const toast = useToast()
  const qc = useQueryClient()

  const pluginsQuery = useQuery({
    queryKey: PLUGINS_KEY,
    queryFn: ({ signal }) => adminApi.listPlugins(signal),
    retry: false,
  })

  const refresh = () => qc.invalidateQueries({ queryKey: PLUGINS_KEY })

  const installMutation = useMutation({
    mutationFn: (id: string) => adminApi.installPlugin(id),
    onSuccess: async () => {
      toast.success('Wtyczka zainstalowana.')
      await refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const enableMutation = useMutation({
    mutationFn: (id: string) => adminApi.enablePlugin(id),
    onSuccess: async () => {
      toast.success('Wtyczka włączona.')
      await refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const disableMutation = useMutation({
    mutationFn: (id: string) => adminApi.disablePlugin(id),
    onSuccess: async () => {
      toast.success('Wtyczka wyłączona.')
      await refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const busyId =
    installMutation.isPending
      ? installMutation.variables
      : enableMutation.isPending
        ? enableMutation.variables
        : disableMutation.isPending
          ? disableMutation.variables
          : null

  const plugins = pluginsQuery.data?.plugins ?? []

  return (
    <section aria-labelledby="sec-plugins-title">
      <h1 className="admin-section__title" id="sec-plugins-title">
        Wtyczki / integracje
      </h1>
      <p className="admin-section__desc">
        Rozszerzenia i integracje platformy. Instaluj oraz włączaj/wyłączaj moduły dostępne dla
        Twojej organizacji.
      </p>

      <SectionState
        loading={pluginsQuery.isLoading}
        error={pluginsQuery.isError ? errorMessage(pluginsQuery.error) : null}
        empty={plugins.length === 0}
        emptyText="Brak dostępnych wtyczek."
        onRetry={() => void pluginsQuery.refetch()}
      >
        {plugins.map((p) => (
          <PluginRow
            key={p.id}
            plugin={p}
            busy={busyId === p.id}
            onInstall={() => installMutation.mutate(p.id)}
            onEnable={() => enableMutation.mutate(p.id)}
            onDisable={() => disableMutation.mutate(p.id)}
          />
        ))}
      </SectionState>
    </section>
  )
}

function PluginRow({
  plugin,
  busy,
  onInstall,
  onEnable,
  onDisable,
}: {
  plugin: PluginView
  busy: boolean
  onInstall: () => void
  onEnable: () => void
  onDisable: () => void
}) {
  const name = plugin.manifest.name || plugin.id
  const version = plugin.manifest.version
  const enabled = plugin.state === 'enabled'

  return (
    <div className="admin-card">
      <div className="admin-card__head">
        <div>
          <h2 className="admin-card__title">
            {name}{' '}
            {plugin.installed ? (
              <span className={`admin-pill ${enabled ? 'admin-pill--ok' : ''}`}>
                {enabled ? 'włączona' : 'wyłączona'}
              </span>
            ) : (
              <span className="admin-pill">dostępna</span>
            )}
          </h2>
          <p className="admin-card__meta">
            {version ? `Wersja ${version}` : ''}
            {plugin.manifest.publisher ? ` · ${plugin.manifest.publisher}` : ''}
            {plugin.manifest.description ? ` · ${plugin.manifest.description}` : ''}
          </p>
        </div>
        <div className="admin-card__actions">
          {!plugin.installed && (
            <button type="button" className="btn btn--primary" onClick={onInstall} disabled={busy}>
              {busy ? 'Instalowanie…' : 'Zainstaluj'}
            </button>
          )}
          {plugin.installed && !enabled && (
            <button type="button" className="btn btn--primary" onClick={onEnable} disabled={busy}>
              {busy ? 'Włączanie…' : 'Włącz'}
            </button>
          )}
          {plugin.installed && enabled && (
            <button type="button" className="btn btn--ghost" onClick={onDisable} disabled={busy}>
              {busy ? 'Wyłączanie…' : 'Wyłącz'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
