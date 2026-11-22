// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * PluginSurfaceView — widok powierzchni (surfaces) wybranej wtyczki.
 * Pobiera /api/plugins/:id/surfaces i listuje miejsca osadzenia (zone/entry/title).
 *
 * Uwaga bezpieczeństwa: w wersji web NIE wykonujemy kodu wtyczki ani nie ładujemy
 * obcych skryptów — prezentujemy deklarowane powierzchnie (manifest). Faktyczne
 * renderowanie powierzchni third-party wymaga sandboxa (powłoka desktop).
 *
 * A11y: nagłówek dialogu, przycisk zamknięcia, lista jako <ul>.
 */
import { useSurfaces } from './hooks'
import type { PluginSurfaceZone, PluginView } from './types'
import { Icon } from '../../lib/Icon'

interface PluginSurfaceViewProps {
  plugin: PluginView
  onClose: () => void
}

const ZONE_LABEL: Record<PluginSurfaceZone, string> = {
  module: 'Moduł (pełny widok)',
  sidebar: 'Panel boczny',
  'reading-pane': 'Panel czytania',
  compose: 'Okno tworzenia',
  settings: 'Ustawienia',
}

export function PluginSurfaceView({ plugin, onClose }: PluginSurfaceViewProps) {
  const surfacesQ = useSurfaces(plugin.id)
  const surfaces = surfacesQ.data ?? []

  return (
    <section className="pl-surface" aria-labelledby="pl-surface-title">
      <div className="pl-surface__head">
        <h2 id="pl-surface-title" className="pl-surface__title">
          Powierzchnie: {plugin.manifest.name}
        </h2>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Zamknij
        </button>
      </div>

      {surfacesQ.isLoading && (
        <p className="pl-empty" role="status">
          <span className="pl-spinner" aria-hidden="true" /> Wczytywanie powierzchni…
        </p>
      )}

      {surfacesQ.isError && (
        <div className="alert alert--error" role="alert">
          Nie udało się wczytać powierzchni wtyczki.
        </div>
      )}

      {!surfacesQ.isLoading && !surfacesQ.isError && surfaces.length === 0 && (
        <p className="pl-empty">Ta wtyczka nie deklaruje powierzchni UI.</p>
      )}

      {surfaces.length > 0 && (
        <ul className="pl-surface__list">
          {surfaces.map((s, i) => (
            <li key={`${s.zone}-${s.entry}-${i}`} className="pl-surface__item">
              <span aria-hidden="true">{s.icon && s.icon.length <= 2 ? s.icon : <Icon name="puzzle" size={16} />}</span>
              <span>{s.title ?? s.entry}</span>
              <span className="pl-surface__zone">{ZONE_LABEL[s.zone] ?? s.zone}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="pl-empty" style={{ padding: '8px 0 0', textAlign: 'left' }}>
        Pełne renderowanie powierzchni wtyczek (zwłaszcza zewnętrznych) dostępne jest w aplikacji
        desktop, w izolowanym środowisku.
      </p>
    </section>
  )
}
