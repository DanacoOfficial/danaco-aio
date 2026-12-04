<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Danaco AiO — powłoka desktop (Electron)

Powłoka desktop pełni rolę **huba**: okno główne ładuje aplikację web Danaco AiO
(front React/Vite), a wokół niej dostarcza dwie zdolności niedostępne w czystej
przeglądarce:

1. **Przeglądarka w hubie** — realne, wielokartowe osadzanie stron WWW wewnątrz
   okna huba (portal kontrahenta, panel banku, dokumentacja) pod kontrolą powłoki.
2. **Agent lokalny** — proces w `main` wystawiający lokalny serwer na `127.0.0.1`,
   będący mostem do sprzętu biurowego (skan/OCR/druk) i do telefonu (Bluetooth).

Front sięga do obu wyłącznie przez wąski, zwalidowany most `window.danaco`
(patrz `src/preload.ts`).

## Architektura

```
  +---------------------------------------------------------------+
  |  Okno huba (BrowserWindow)                                     |
  |   - ładuje APP_URL = zaufana aplikacja web (React/Vite)        |
  |   - preload → window.danaco = { agent, browser }              |
  |                                                               |
  |   +-----------------------------+                              |
  |   | Przeglądarka w hubie        |  WebContentsView per karta   |
  |   | (browser-view.ts)           |  sandbox + osobna partycja   |
  |   | NIEZAUFANA treść, BEZ       |  (izolacja ciasteczek)       |
  |   | window.danaco               |                              |
  |   +-----------------------------+                              |
  +-------------------------------+-------------------------------+
                                  │ ipcRenderer.invoke (IpcChannels)
                                  ▼
  +---------------------------------------------------------------+
  |  Proces główny (main.ts)                                       |
  |   - registerBrowserIpc → HubBrowserManager (karty/nawigacja)   |
  |   - LocalAgent (local-agent/index.ts)                          |
  |       ├─ HardwareService → backend wg platformy               |
  |       │     WIA/TWAIN (Win) · SANE/CUPS (Linux) · fallback     |
  |       ├─ StubPhoneBridge (most BT, model KDE Connect)          |
  |       └─ LocalAgentServer → nasłuch tylko 127.0.0.1           |
  +-------------------------------+-------------------------------+
                                  │ Bluetooth / loopback (parowanie QR)
                                  ▼
                              📱 Telefon
```

### Kanały IPC (`src/ipc.ts`)

`src/ipc.ts` jest **jedynym źródłem prawdy** dla nazw kanałów — importują go i
`main.ts` (rejestruje `ipcMain.handle`), i `preload.ts` (woła `ipcRenderer.invoke`).
Literówka w nazwie kanału jest błędem kompilacji. Wynik każdej operacji ma kształt
`AgentResult` (`ok`/`code`/`message`/`data`); `code` należy do skończonego zbioru
(`ok`, `not_implemented_on_this_host`, `not_paired`, `invalid_request`, …).

### Model bezpieczeństwa

- Okno huba: `contextIsolation:true`, `nodeIntegration:false`. `sandbox` jest
  wyłączony **tylko** dla huba, bo preload musi zaimportować lokalny moduł
  kontraktu kanałów (`ipc.js`) — bez bundlera sandboxowany preload tego nie
  potrafi. Renderer huba ładuje wyłącznie zaufaną aplikację web (`APP_URL`).
- Przeglądarka w hubie: **pełny sandbox**, `contextIsolation`, brak preload —
  obce strony nie widzą `window.danaco`; dozwolone wyłącznie `http/https`;
  `window.open`/`target=_blank` → przeglądarka systemowa; osobna partycja sesji
  per karta.
- Agent lokalny: serwer nasłuchuje **wyłącznie na `127.0.0.1`** (twarde odrzucenie
  żądań spoza loopbacku), sekrety/parowanie z ograniczoną ważnością tokenu.

## API mostu (`window.danaco`)

```ts
window.danaco.agent.ping()
window.danaco.agent.listDevices()
window.danaco.agent.scan({ dpi, color, format, duplex })
window.danaco.agent.print({ documentRef, copies, duplex })
window.danaco.agent.ocr({ documentRef, languages })
window.danaco.agent.phoneStatus()
window.danaco.agent.phonePair()            // → token + endpoint do kodu QR
window.danaco.agent.phoneSendSms({ to, body })
window.danaco.agent.phoneSendFile({ documentRef, fileName })

window.danaco.browser.openTab(url, bounds?) // → id karty
window.danaco.browser.navigate(url, id?)
window.danaco.browser.back/forward/reload/stop(id?)
window.danaco.browser.listTabs()
window.danaco.browser.activateTab(id) / closeTab(id)
window.danaco.browser.setBounds(rect) / setVisible(bool)
window.danaco.browser.onTabsChanged(cb)     // push stanu (pasek adresu/kart)
```

Typy są eksportowane z `src/preload.ts` (`DanacoBridge`, `DanacoAgentApi`,
`DanacoBrowserApi`) — front może je zaimportować dla bezpiecznego typowania.

## Uruchomienie

```bash
# z katalogu apps/desktop
pnpm build        # tsc → dist/
pnpm start        # electron . (wymaga GUI/X11)

# adres aplikacji web (domyślnie http://127.0.0.1:5174):
APP_URL=https://os.danaco-core.pl:8091 pnpm start

# sama kontrola typów (CI/headless):
pnpm typecheck
```

> Środowiska headless (CI) nie odpalają GUI — używaj `pnpm typecheck`. Pełne
> uruchomienie wymaga serwera X/Waylanda.

## Co jest „prawdziwe”, a co stub

Realne: hub + przeglądarka wielokartowa (nawigacja, historia, pasek adresu,
izolacja per-karta), kanał IPC, serwer `127.0.0.1`, wybór backendu sprzętu wg
platformy, walidacja wejścia, logika parowania telefonu.

Stub (z zachowanym kontraktem `not_implemented_on_this_host`): realne sterowniki
skanera/drukarki, silnik OCR, transport Bluetooth do telefonu. Punkty podpięcia
opisuje `src/local-agent/README.md`.
