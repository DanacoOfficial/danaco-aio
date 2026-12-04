// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Panel admina Danaco — "Centrum łączności".
 *
 * Widoczny na hoście admin.* (patrz App.tsx). Po zalogowaniu zarządza WSZYSTKIMI
 * integracjami i kontami: profil/bezpieczeństwo, konta e-mail, kanały
 * (komunikatory), wtyczki, urządzenia.
 *
 * Nagłówek: marka + dane użytkownika + „Wyloguj” + CTA „Przejdź do Danaco AiO →”
 * (SSO przez współdzielone cookie na .danaco-group.pl). Treść: zakładki (role=tab).
 *
 * Dostępność: zakładki jako role=tablist/tab z aria-selected/aria-controls,
 * panele role=tabpanel; nawigacja klawiaturą strzałkami; wszystkie kontrolki to
 * <button>; toasty w aria-live (ToastProvider). Reużywa hooka useAuth (GET
 * /api/auth/me) i klienta src/lib/api.ts.
 */
import { useRef, useState } from 'react'
import { useAuth } from '../auth/useAuth'
import { ToastProvider } from './ui'
import { ProfileSection } from './sections/ProfileSection'
import { MailSection } from './sections/MailSection'
import { ChannelsSection } from './sections/ChannelsSection'
import { PluginsSection } from './sections/PluginsSection'
import { DevicesSection } from './sections/DevicesSection'
import { Icon, type IconName } from '../lib/Icon'
import './admin.css'

type TabId = 'profile' | 'mail' | 'channels' | 'plugins' | 'devices'

interface TabDef {
  id: TabId
  title: string
  icon: IconName
}

const TABS: TabDef[] = [
  { id: 'profile', title: 'Profil i bezpieczeństwo', icon: 'shield' },
  { id: 'mail', title: 'Konta e-mail', icon: 'mail' },
  { id: 'channels', title: 'Kanały', icon: 'message' },
  { id: 'plugins', title: 'Wtyczki', icon: 'puzzle' },
  { id: 'devices', title: 'Urządzenia', icon: 'smartphone' },
]

/**
 * Domena nadrzędna bieżącego hosta (admin.danaco-group.pl -> danaco-group.pl). Wcześniej
 * zaszyta domena danaco-core.pl sprzed przeprowadzki (bez certyfikatu) psuła przejście
 * do panelu operacyjnego (audyt 07.10.2026).
 */
function baseDomain(): string {
  const parts = window.location.hostname.split('.')
  return parts.length > 2 ? parts.slice(1).join('.') : parts.join('.')
}

/** Docelowy adres panelu operacyjnego (SSO). Uwzględnia ?next jeśli był. */
function aioTarget(): string {
  const base = baseDomain()
  let next: string | null = null
  try {
    next = new URLSearchParams(window.location.search).get('next')
  } catch {
    next = null
  }
  if (next) {
    try {
      const url = new URL(next)
      // Bezpieczeństwo: przekierowujemy wyłącznie w obrębie bieżącej domeny (https).
      if (url.protocol === 'https:' && url.hostname.endsWith(`.${base}`)) {
        return next
      }
    } catch {
      // nieprawidłowy next — ignorujemy
    }
  }
  // Panel operacyjny: login.<domena> (aio.<domena> przekierowuje w Caddy na admin.).
  return `https://login.${base}`
}

function AdminPanelInner() {
  const { user, logout } = useAuth()
  const [active, setActive] = useState<TabId>('profile')
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  function onTabKeyDown(e: React.KeyboardEvent, index: number) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    let nextIndex = index
    if (e.key === 'ArrowDown') nextIndex = (index + 1) % TABS.length
    else if (e.key === 'ArrowUp') nextIndex = (index - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = TABS.length - 1
    const nextTab = TABS[nextIndex]
    setActive(nextTab.id)
    tabRefs.current[nextTab.id]?.focus()
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header__brand">
          <strong>DANACO</strong> <span>Centrum łączności</span>
        </div>
        <div className="admin-header__sub" aria-hidden="true">
          Panel administracyjny
        </div>
        <div className="admin-header__spacer" />
        {user && (
          <span className="admin-header__user">
            <strong>{user.displayName}</strong>
            {user.tenant?.name ? ` · ${user.tenant.name}` : ''}
          </span>
        )}
        <a className="admin-cta" href={aioTarget()}>
          Przejdź do Danaco AiO →
        </a>
        <button type="button" className="btn btn--ghost" onClick={() => void logout()}>
          Wyloguj
        </button>
      </header>

      <div className="admin-body">
        <nav className="admin-tabs" aria-label="Sekcje Centrum łączności">
          <div className="admin-tabs__title">Centrum łączności</div>
          <div role="tablist" aria-orientation="vertical" aria-label="Sekcje">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el
                }}
                type="button"
                role="tab"
                id={`admin-tab-${t.id}`}
                aria-selected={active === t.id}
                aria-controls={`admin-panel-${t.id}`}
                tabIndex={active === t.id ? 0 : -1}
                className="admin-tab"
                onClick={() => setActive(t.id)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
              >
                <span className="admin-tab__icon" aria-hidden="true">
                  <Icon name={t.icon} size={18} />
                </span>
                <span>{t.title}</span>
              </button>
            ))}
          </div>
        </nav>

        <main
          className="admin-content"
          role="tabpanel"
          id={`admin-panel-${active}`}
          aria-labelledby={`admin-tab-${active}`}
          tabIndex={0}
        >
          {active === 'profile' && <ProfileSection />}
          {active === 'mail' && <MailSection />}
          {active === 'channels' && <ChannelsSection />}
          {active === 'plugins' && <PluginsSection />}
          {active === 'devices' && <DevicesSection />}
        </main>
      </div>
    </div>
  )
}

/**
 * Korzeń panelu admina. Zakłada, że jest osadzony wewnątrz QueryClientProvider
 * (App.tsx zapewnia jeden wspólny klient dla bramki auth i obu powierzchni).
 */
export function AdminPanel() {
  return (
    <ToastProvider>
      <AdminPanelInner />
    </ToastProvider>
  )
}
