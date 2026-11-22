<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Desktop/Electron — specyfikacja wdrożenia backendów sprzętu (P3.5)

## Status środowiskowy (uczciwie)
Serwer VPS NIE ma środowiska Electron (brak GUI) ani realnego sprzętu (skanery/drukarki/BT).
Działającego mostu sprzętowego NIE da się tu zbudować ani przetestować. Na serwerze
zweryfikowano jedynie, że część niesprzętowa **typecheckuje się czysto** (porty/adaptery,
IPC, struktura komend). Komendy sprzętowe zwracają strukturalny `not_implemented_on_this_host`
(uczciwy stub, nie ściema). Poniższy plan jest gotowy do wykonania w środowisku docelowym
(maszyna z Electron + sprzęt).

## Architektura (jest)
`src/local-agent/` = agent lokalny (porty: hardware.ts, phone-bridge.ts, platform.ts) za IPC
(`ipc.ts`, `preload.ts` → `window.danaco`). Adaptery sprzętu to interfejsy z implementacją
referencyjną-stub. Wystarczy podmienić implementacje per platforma.

## Plan per zdolność
| Zdolność | Realizacja | Test | Wymaga |
|---|---|---|---|
| **Druk** | CUPS przez `child_process` (`lp`/`lpr`, `lpstat -p` lista drukarek); Windows: `Print` API / `pdf-to-printer` | wydruk testowy na drukarce/PDF | OS z CUPS lub Windows |
| **Skan** | Linux: SANE `scanimage`; Windows: WIA (PowerShell/WIA COM); macOS: ICA | skan do PNG/PDF | skaner + sterowniki |
| **OCR** | `tesseract` (child_process) lub `tesseract.js`; języki `pol`+`eng` | OCR znanego obrazu → tekst | tesseract zainstalowany |
| **Bluetooth (most telefon)** | `noble`/`@abandonware/noble` (BLE); parowanie + transfer; SMS/plik przez profil | parowanie z telefonem testowym | adapter BT + telefon |
| **mTLS agent↔front** | TLS z certyfikatem klienta (NIE „ws://127.0.0.1 + mutual-TLS" jak w README — to in-process IPC); jeśli agent jako lokalny serwer: `https` + client cert, pinning | handshake mTLS, odrzucenie bez certu | wygenerowane certy |
| **Pakowanie** | `electron-builder` (NSIS/dmg/AppImage), auto-update (`electron-updater` + serwer feedów), podpis (Authenticode/notarization) | build artefaktów per OS, instalacja | toolchain per OS + certy podpisu |

## Kolejność
1. mTLS/most desktop↔front (kontrakt komunikacji — część da się typować bez sprzętu).
2. Druk (CUPS — najprostszy, child_process).
3. OCR (tesseract).
4. Skan (SANE/WIA).
5. Bluetooth (noble).
6. Pakowanie + auto-update + podpis.

## Zmiana wobec README
README opisuje most jako `ws://127.0.0.1 + mutual-TLS`; w kodzie to in-process IPC (Electron
preload). Dla realnego agenta-serwera lokalnego należy wdrożyć mTLS jak wyżej; albo utrzymać
in-process IPC i usunąć mylący opis. Do decyzji przy realizacji.
