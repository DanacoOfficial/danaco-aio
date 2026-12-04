// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * AiApp — widok modułu AI (trasa /ai). Łączy:
 *   - panel asystenta (podsumuj / odpowiedz / triage),
 *   - informację o tłumaczu interaktywnym (działa globalnie po zaznaczeniu tekstu),
 *   - sam komponent tłumacza (na wypadek, gdyby powłoka nie montowała go globalnie).
 *
 * Diagnostyka konfiguracji AI (useAiStatus) steruje dostępnością akcji i czytelnym
 * komunikatem o braku konfiguracji (503 'ai_not_configured').
 *
 * Spina wyłącznie komponenty modułu — pliki w apps/web/src/modules/ai/.
 */
import './ai.css'
import { AssistantPanel } from './AssistantPanel'
import { InteractiveTranslator } from './InteractiveTranslator'
import { useAiStatus } from './hooks'

export function AiApp() {
  const statusQ = useAiStatus()
  // Domyślnie zakładamy skonfigurowane, dopóki diagnostyka nie powie inaczej —
  // unikamy fałszywej blokady przy chwilowym błędzie ping.
  const configured = statusQ.data ? statusQ.data.configured : true

  return (
    <div className="ai-root">
      <header className="ai-header">
        <div>
          <h1 className="ai-header__title">Asystent AI</h1>
          <p className="ai-header__subtitle">
            Podsumowania, propozycje odpowiedzi i triage wiadomości. Zaznacz dowolny tekst na
            stronie, aby przetłumaczyć go w miejscu (skrót: Ctrl/Cmd + Shift + T).
          </p>
        </div>
      </header>

      {statusQ.data && !statusQ.data.configured && (
        <div className="alert alert--error" role="status">
          Moduł AI nie jest skonfigurowany w tej przestrzeni (brak klucza dostawcy). Skontaktuj się
          z administratorem, aby włączyć funkcje asystenta i tłumacza.
        </div>
      )}

      <AssistantPanel configured={configured} />

      <section className="ai-panel" aria-labelledby="ai-translate-heading">
        <h2 id="ai-translate-heading" className="ai-header__title" style={{ fontSize: '1.1rem' }}>
          Tłumacz interaktywny
        </h2>
        <p className="ai-hint">
          Zaznacz tekst w dowolnym miejscu powłoki — pojawi się przycisk „Przetłumacz”. Możesz też
          użyć skrótu klawiszowego <strong>Ctrl/Cmd + Shift + T</strong>. Język docelowy zmienisz w
          dymku tłumaczenia (domyślnie polski).
        </p>
      </section>

      {/* Montujemy tłumacz lokalnie — gdy powłoka montuje go globalnie, oba
          działają niezależnie (każdy reaguje na własne zaznaczenie). */}
      <InteractiveTranslator configured={configured} />
    </div>
  )
}
