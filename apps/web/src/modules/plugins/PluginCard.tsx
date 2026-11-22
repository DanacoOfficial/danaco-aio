// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * PluginCard — karta pojedynczej wtyczki: manifest (nazwa, wydawca, opis),
 * status, zaufanie (first/third-party), zdolności (capabilities) oraz akcje
 * zależne od stanu: Zainstaluj / Włącz / Wyłącz, plus „Pokaż powierzchnię”.
 *
 * Akcje są kontrolowane przez rodzica (PluginsApp) — karta jest prezentacyjna.
 * A11y: akcje to <button>, status z aria-label, ikony aria-hidden.
 */
import type { PluginCapability, PluginView } from './types'
import { Icon } from '../../lib/Icon'

interface PluginCardProps {
  plugin: PluginView
  busy: boolean
  hasSurface: boolean
  onInstall: (id: string) => void
  onEnable: (id: string) => void
  onDisable: (id: string) => void
  onShowSurface: (id: string) => void
}

const STATE_LABEL: Record<PluginView['state'], string> = {
  available: 'Dostępna',
  installed: 'Zainstalowana',
  enabled: 'Włączona',
  disabled: 'Wyłączona',
  error: 'Błąd',
}

const CAP_LABEL: Record<PluginCapability, string> = {
  'ui.surface': 'powierzchnia UI',
  'http.outbound': 'sieć (HTTP)',
  'mail.read': 'odczyt poczty',
  'mail.send': 'wysyłka poczty',
  'storage.kv': 'magazyn danych',
  'jobs.schedule': 'zadania w tle',
  'events.subscribe': 'zdarzenia',
  'ai.invoke': 'dostęp do AI',
}

function capLabel(cap: PluginCapability): string {
  return CAP_LABEL[cap] ?? cap
}

export function PluginCard({
  plugin,
  busy,
  hasSurface,
  onInstall,
  onEnable,
  onDisable,
  onShowSurface,
}: PluginCardProps) {
  const { manifest, state, id } = plugin
  const icon = manifest.surfaces?.[0]?.icon ?? ''

  return (
    <article className="pl-card" aria-label={`Wtyczka ${manifest.name}`}>
      <div className="pl-card__top">
        <div className="pl-card__icon" aria-hidden="true">
          {icon && icon.length <= 2 ? icon : <Icon name="puzzle" size={18} />}
        </div>
        <div className="pl-card__heading">
          <h3 className="pl-card__name">{manifest.name}</h3>
          <span className="pl-card__publisher">
            {manifest.publisher} · v{manifest.version}
          </span>
        </div>
      </div>

      <p className="pl-card__desc">{manifest.description}</p>

      <div className="pl-badges">
        <span className={`pl-status pl-status--${state}`} aria-label={`Status: ${STATE_LABEL[state]}`}>
          <span className="pl-status__dot" aria-hidden="true" />
          {STATE_LABEL[state]}
        </span>
        <span className="pl-trust">
          {manifest.trust === 'first-party' ? 'Danaco (zaufana)' : 'Zewnętrzna'}
        </span>
      </div>

      {manifest.capabilities.length > 0 && (
        <div className="pl-badges" aria-label="Wymagane zdolności">
          {manifest.capabilities.map((c) => (
            <span key={c} className="pl-badge pl-badge--cap">
              {capLabel(c)}
            </span>
          ))}
        </div>
      )}

      <div className="pl-card__actions">
        {!plugin.installed && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onInstall(id)}
            disabled={busy}
          >
            {busy ? <span className="pl-spinner" aria-hidden="true" /> : 'Zainstaluj'}
          </button>
        )}

        {plugin.installed && state !== 'enabled' && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onEnable(id)}
            disabled={busy}
          >
            {busy ? <span className="pl-spinner" aria-hidden="true" /> : 'Włącz'}
          </button>
        )}

        {plugin.installed && state === 'enabled' && (
          <button type="button" className="btn" onClick={() => onDisable(id)} disabled={busy}>
            {busy ? <span className="pl-spinner" aria-hidden="true" /> : 'Wyłącz'}
          </button>
        )}

        {hasSurface && plugin.installed && (
          <button type="button" className="btn btn--ghost" onClick={() => onShowSurface(id)}>
            Pokaż powierzchnię
          </button>
        )}
      </div>
    </article>
  )
}
