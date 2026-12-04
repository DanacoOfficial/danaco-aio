// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * BrowserApp — web-owa namiastka modułu Przeglądarka.
 *
 * Pełna przeglądarka w hubie (zakładki, sesje, integracja z modułami) dostępna jest
 * wyłącznie w aplikacji desktop (Electron). W wersji web oferujemy ograniczony
 * podgląd przez <iframe> z restrykcyjnym `sandbox` — jako namiastkę. Wiele witryn
 * blokuje osadzanie (X-Frame-Options / CSP), o czym uprzedzamy użytkownika.
 *
 * Bezpieczeństwo: iframe ma sandbox bez 'allow-same-origin' względem naszej domeny
 * (allow-scripts oddzielnie, by ograniczyć dostęp do naszego kontekstu). Akceptujemy
 * wyłącznie adresy http/https; inne schematy odrzucamy.
 *
 * A11y: pole adresu jako <label>+<input>, akcja jako <button>, iframe z title.
 */
import { useState, type FormEvent } from 'react'
import { Icon } from '../../lib/Icon'
import './browser.css'

/** Sprawdza i normalizuje adres do bezpiecznego http/https. */
function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.toString()
  } catch {
    return null
  }
}

export function BrowserApp() {
  const [input, setInput] = useState('')
  const [src, setSrc] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function go() {
    setError(null)
    const url = normalizeUrl(input)
    if (!url) {
      setError('Podaj poprawny adres http(s).')
      setSrc(null)
      return
    }
    setSrc(url)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    go()
  }

  return (
    <div className="br-root">
      <div className="br-notice" role="note">
        <span className="br-notice__icon" aria-hidden="true">
          <Icon name="globe" size={18} />
        </span>
        <div>
          <h1 className="br-notice__title">Przeglądarka w hubie dostępna w aplikacji desktop</h1>
          <p className="br-notice__text">
            Pełna przeglądarka zintegrowana z platformą (zakładki, sesje, współpraca z modułami)
            działa w aplikacji desktop Danaco. Poniżej znajdziesz ograniczony podgląd stron jako
            namiastkę — część witryn może blokować osadzanie ze względów bezpieczeństwa.
          </p>
        </div>
      </div>

      <form className="br-bar" onSubmit={onSubmit} role="search" aria-label="Adres strony">
        <label htmlFor="br-url" className="sr-only">
          Adres strony do podglądu
        </label>
        <input
          id="br-url"
          className="input br-bar__input"
          type="text"
          inputMode="url"
          placeholder="np. https://www.danaco-core.pl"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="btn btn--primary">
          Otwórz podgląd
        </button>
      </form>

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      <div className="br-frame-wrap">
        {src ? (
          <iframe
            key={src}
            className="br-frame"
            src={src}
            title="Podgląd strony (namiastka przeglądarki)"
            sandbox="allow-scripts allow-forms allow-popups"
            referrerPolicy="no-referrer"
            loading="lazy"
          />
        ) : (
          <div className="br-frame-empty">
            <div className="br-frame-empty__inner">
              <div className="br-frame-empty__icon" aria-hidden="true">
                <Icon name="compass" size={36} strokeWidth={1.5} />
              </div>
              <p className="br-notice__text">
                Wpisz adres powyżej, aby zobaczyć ograniczony podgląd. Po pełną przeglądarkę sięgnij
                do aplikacji desktop.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
