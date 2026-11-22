// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Powłoka 5-strefowa Danaco AiO.
 *
 * Lewy rail: strefy KOMUNIKACJA / PRACA / ROZRYWKA / NARZĘDZIA / SYSTEM.
 * Środkowy sidebar: nawigacja modułów wybranej strefy (z CORE_MODULES).
 * Prawa część: nagłówek + treść aktywnego modułu (Outlet routera).
 *
 * Dostępność: rail to <nav> z przyciskami i aria-current; sidebar to lista
 * (<ul>/<li>) z linkami NavLink (aria-current="page"); skip-link do treści;
 * widoczny focus zapewnia styles.css.
 */
import { useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import type { ShellZone } from '@danaco-aio/contracts'
import { useAuth } from '../auth/useAuth'
import {
  SHELL_ZONES,
  buildModuleRegistry,
  iconGlyph,
  modulesByZone,
  type RegisteredModule,
} from './ModuleRegistry'
import { NotificationBell } from './NotificationBell'

function activeZoneFromPath(path: string, registry: RegisteredModule[]): ShellZone {
  const match = registry.find(
    (m) => path === m.descriptor.route || path.startsWith(m.descriptor.route + '/'),
  )
  return match?.descriptor.zone ?? 'communication'
}

export function Layout() {
  const { user, logout, hasPermission } = useAuth()
  const location = useLocation()
  const registry = useMemo(() => buildModuleRegistry(), [])

  const [zone, setZone] = useState<ShellZone>(() =>
    activeZoneFromPath(location.pathname, registry),
  )

  // Filtrowanie modułów po uprawnieniu (jeśli moduł deklaruje requiredPermission).
  const visible = useMemo(
    () =>
      registry.filter(
        (m) =>
          !m.descriptor.requiredPermission || hasPermission(m.descriptor.requiredPermission),
      ),
    [registry, hasPermission],
  )

  const zoneModules = modulesByZone(visible, zone)
  const zoneMeta = SHELL_ZONES.find((z) => z.id === zone)

  const activeModule = registry.find(
    (m) =>
      location.pathname === m.descriptor.route ||
      location.pathname.startsWith(m.descriptor.route + '/'),
  )

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">
        Przejdź do treści
      </a>

      {/* Rail stref */}
      <nav className="zone-rail" aria-label="Strefy platformy">
        <div className="zone-rail__brand" aria-hidden="true">
          DANACO
          <br />
          AiO
        </div>
        {SHELL_ZONES.map((z) => (
          <button
            key={z.id}
            type="button"
            className="zone-rail__btn"
            aria-current={zone === z.id ? 'true' : undefined}
            aria-label={`Strefa ${z.title}`}
            onClick={() => setZone(z.id)}
          >
            <span className="zone-rail__icon" aria-hidden="true">
              {z.icon}
            </span>
            <span>{z.title}</span>
          </button>
        ))}
      </nav>

      {/* Sidebar modułów strefy */}
      <nav className="module-nav" aria-label={`Moduły strefy ${zoneMeta?.title ?? ''}`}>
        <div className="module-nav__zone-title">{zoneMeta?.title}</div>
        {zoneModules.length === 0 ? (
          <p className="module-nav__empty">Brak dostępnych modułów w tej strefie.</p>
        ) : (
          <ul className="module-nav__list">
            {zoneModules.map((m) => (
              <li key={m.descriptor.id}>
                <NavLink
                  to={m.descriptor.route}
                  className="module-nav__link"
                  aria-label={m.descriptor.title}
                >
                  <span aria-hidden="true">{iconGlyph(m.descriptor.icon)}</span>
                  <span>{m.descriptor.title}</span>
                  {m.descriptor.id !== 'mail' && (
                    <span className="badge-soon" aria-hidden="true">
                      wkrótce
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </nav>

      {/* Główny obszar */}
      <div className="main-area">
        <header className="main-header">
          <h1 className="main-header__title">{activeModule?.descriptor.title ?? 'Danaco AiO'}</h1>
          <div className="main-header__spacer" />
          {user && <NotificationBell />}
          {user && (
            <div className="user-chip">
              <span>
                {user.displayName}
                {user.tenant?.name ? ` · ${user.tenant.name}` : ''}
              </span>
              <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
                Wyloguj
              </button>
            </div>
          )}
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
