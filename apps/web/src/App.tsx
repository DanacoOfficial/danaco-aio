// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Korzeń aplikacji Danaco AiO — ROZDZIAŁ DWÓCH POWIERZCHNI po HOŚCIE.
 *
 *  - host `admin.*` (np. admin.danaco-group.pl) = PANEL ADMINA ("Centrum
 *    łączności"): rejestracja/logowanie (istniejący LoginView) + zarządzanie
 *    wszystkimi integracjami i kontami (<AdminPanel/>).
 *  - pozostałe hosty (np. login.danaco-group.pl, aio.danaco-group.pl -> 301 na admin., localhost) = PANEL OPERACYJNY:
 *    istniejąca powłoka 5-strefowa (QueryClientProvider + Router + Layout).
 *
 * Wspólne cookie sesji na .danaco-group.pl (COOKIE_DOMAIN) zapewnia SSO między admin.* i aio.*.
 * Bramka auth korzysta z istniejącego hooka useAuth (GET /api/auth/me).
 *
 * Uwaga: utrzymujemy JEDEN QueryClientProvider na całą aplikację, aby bramka
 * auth i obie powierzchnie współdzieliły ten sam cache sesji (logout/refresh).
 */
import { Suspense, useMemo } from 'react'
import { QueryClient, QueryCache, MutationCache, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useAuth, AUTH_ME_KEY } from './auth/useAuth'
import { LoginView } from './auth/LoginView'
import { Layout } from './shell/Layout'
import { ErrorBoundary } from './shell/ErrorBoundary'
import { buildModuleRegistry } from './shell/ModuleRegistry'
import { AdminPanel } from './admin'
import { ApiClientError } from './lib/api'
import './auth/auth.css'

// Globalny handler 401: gdy DOWOLNE wywołanie API zwróci 401 (wygasła sesja),
// czyścimy cache sesji -> bramka renderuje login zamiast cichych błędów w modułach.
function handleAuthError(err: unknown): void {
  if (err instanceof ApiClientError && err.status === 401) {
    queryClient.setQueryData(AUTH_ME_KEY, null)
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAuthError }),
  mutationCache: new MutationCache({ onError: handleAuthError }),
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

function ModuleFallback() {
  return (
    <div className="center-screen" role="status" aria-live="polite">
      Ładowanie modułu…
    </div>
  )
}

/** Czy bieżący host to powierzchnia admina (admin.danaco-group.pl i każdy „admin.”). */
function isAdminHost(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.startsWith('admin.')
}

/**
 * Adres centrum logowania (admin.<domena nadrzędna> bieżącego hosta), np. login.danaco-group.pl
 * -> https://admin.danaco-group.pl. Wcześniej zaszyty admin.danaco-core.pl (domena sprzed
 * przeprowadzki, bez certyfikatu) - powierzchnia operacyjna przekierowywała na błąd TLS
 * (audyt 07.10.2026).
 */
function adminOrigin(): string {
  const parts = window.location.hostname.split('.')
  const base = parts.length > 2 ? parts.slice(1).join('.') : parts.join('.')
  return `https://admin.${base}`
}

/** Czy działamy lokalnie (dev) — wtedy nie przekierowujemy na centrum logowania admin.*. */
function isLocalHost(): boolean {
  if (typeof window === 'undefined') return false
  const h = window.location.hostname
  return h === 'localhost' || h === '127.0.0.1'
}

/** Trasy chronione powłoki operacyjnej — dostępne dopiero po zalogowaniu. */
function ShellRoutes() {
  const registry = useMemo(() => buildModuleRegistry(), [])

  // Domyślna trasa: pierwszy moduł komunikacji (poczta), jeśli istnieje.
  const defaultRoute =
    registry.find((m) => m.descriptor.zone === 'communication')?.descriptor.route ?? '/mail'

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to={defaultRoute} replace />} />
        {registry.map((m) => {
          const Comp = m.component
          const path = m.nested ? `${m.descriptor.route}/*` : m.descriptor.route
          return (
            <Route
              key={m.descriptor.id}
              path={path}
              element={
                <ErrorBoundary key={m.descriptor.id} name={m.descriptor.title}>
                  <Suspense fallback={<ModuleFallback />}>
                    <Comp />
                  </Suspense>
                </ErrorBoundary>
              }
            />
          )
        })}
        <Route path="*" element={<Navigate to={defaultRoute} replace />} />
      </Route>
    </Routes>
  )
}

/** Powłoka operacyjna (router + Layout). Zachowanie 1:1 z poprzednią wersją. */
function OperationalSurface() {
  return (
    <BrowserRouter>
      <ShellRoutes />
    </BrowserRouter>
  )
}

/** Ekran przekierowania na logowanie admina (panel operacyjny wymaga sesji z admin.*). */
function RedirectingToAdmin() {
  return (
    <div className="auth-redirect" role="status" aria-live="polite">
      <div className="auth-redirect__card">
        <div className="auth-redirect__mark">DANACO <span>AiO</span></div>
        <h2>Dostęp przez centrum logowania</h2>
        <p>Logowanie do Danaco AiO odbywa się w centrum zarządzania. Za chwilę przeniesiemy Cię do bezpiecznego logowania.</p>
        <a className="abtn abtn--key" href={`${adminOrigin()}/`}>Przejdź do logowania →</a>
      </div>
    </div>
  )
}

/** Bramka host-aware: wybiera powierzchnię i egzekwuje uwierzytelnienie. */
function Gate() {
  const { isAuthenticated, isLoading } = useAuth()
  const adminHost = isAdminHost()

  if (isLoading) {
    return (
      <div className="center-screen" role="status" aria-live="polite">
        Wczytywanie sesji…
      </div>
    )
  }

  // --- Powierzchnia ADMINA (admin.*) ---
  if (adminHost) {
    if (!isAuthenticated) {
      // Rejestracja organizacji + logowanie (hasło/PIN/passkey) — istniejący widok.
      return <LoginView />
    }
    return (
      <ErrorBoundary name="Centrum łączności">
        <AdminPanel />
      </ErrorBoundary>
    )
  }

  // --- Powierzchnia OPERACYJNA (aio.*, localhost, inne) ---
  if (!isAuthenticated) {
    // Lokalnie (dev) logujemy się na miejscu — bez przekierowania na admin.
    if (isLocalHost()) {
      return <LoginView />
    }
    // Produkcyjnie kierujemy na logowanie admina (SSO przez wspólne cookie).
    const next = encodeURIComponent(window.location.href)
    window.location.href = `${adminOrigin()}/?next=${next}`
    return <RedirectingToAdmin />
  }

  return <OperationalSurface />
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  )
}
