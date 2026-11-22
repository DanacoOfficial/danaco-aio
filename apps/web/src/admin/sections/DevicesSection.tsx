// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sekcja "Urządzenia (parowanie)" panelu admina.
 *
 * Parowanie telefonu (Bluetooth) oraz sprzęt skanowania / OCR / druku obsługuje
 * aplikacja desktopowa Danaco AiO (Electron). Web nie ma dostępu do tych zasobów
 * sprzętowych, dlatego prezentujemy instrukcję oraz miejsce na kod parowania QR,
 * który pojawi się, gdy aplikacja desktopowa zgłosi gotowość (placeholder).
 */
import { Icon } from '../../lib/Icon'

export function DevicesSection() {
  return (
    <section aria-labelledby="sec-devices-title">
      <h1 className="admin-section__title" id="sec-devices-title">
        Urządzenia (parowanie)
      </h1>
      <p className="admin-section__desc">
        Parowanie telefonu i obsługa sprzętu lokalnego.
      </p>

      <div className="admin-card">
        <h2 className="admin-card__title">Wymagana aplikacja desktopowa</h2>
        <p className="admin-card__meta">
          Parowanie telefonu przez Bluetooth oraz obsługa sprzętu (skaner, OCR, drukarka) odbywa się
          przez aplikację desktopową <strong>Danaco AiO</strong> (Electron). Przeglądarka nie ma
          dostępu do tych urządzeń ze względów bezpieczeństwa systemu operacyjnego.
        </p>
        <ol className="admin-card__meta" style={{ paddingLeft: 18, marginTop: 12 }}>
          <li>Zainstaluj i uruchom aplikację desktopową Danaco AiO na komputerze.</li>
          <li>Zaloguj się tym samym kontem co tutaj.</li>
          <li>
            W aplikacji desktopowej wybierz „Sparuj urządzenie” — pojawi się kod QR do zeskanowania
            telefonem.
          </li>
        </ol>
      </div>

      <div className="admin-card" aria-label="Miejsce na kod parowania QR">
        <h2 className="admin-card__title">Kod parowania</h2>
        <div
          className="admin-state admin-state--empty"
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            padding: 32,
          }}
        >
          <span aria-hidden="true">
            <Icon name="smartphone" size={40} strokeWidth={1.5} />
          </span>
          <p style={{ margin: 0 }}>
            Kod QR do parowania pojawi się tutaj, gdy aplikacja desktopowa Danaco AiO będzie aktywna.
          </p>
          {/* TODO: integracja z mostem desktopowym (DanacoHUB) — pobranie i odświeżanie kodu QR. */}
        </div>
      </div>
    </section>
  )
}
