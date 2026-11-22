<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Agent lokalny Danaco AiO

Agent lokalny to **lekki proces natywny**, instalowany na stacji roboczej użytkownika
obok powłoki desktop (Electron). Jego zadaniem jest udostępnienie sprzętu biurowego
oraz mostu do telefonu — czyli rzeczy, których przeglądarka i piaskownica renderera
nie mogą dotknąć — w sposób **kontrolowany i bezpieczny**.

> Status: SZKIELET Z DZIAŁAJĄCĄ STRUKTURĄ. Agent działa jako proces w `main`
> (klasa `LocalAgent`, `src/local-agent/index.ts`): uruchamia serwer lokalny na
> `127.0.0.1`, wybiera backend sprzętowy wg platformy i rejestruje handlery IPC.
> Operacje sprzętowe/telefoniczne zwracają `not_implemented_on_this_host` tam,
> gdzie brak sprzętu/sterownika — ale walidacja wejścia, wybór backendu,
> parowanie telefonu (token + ważność) i kanał IPC są realne.
>
> Pliki:
> - `types.ts` — kontrakty zleceń i interfejsy backendów/mostu;
> - `platform.ts` — wykrywanie platformy + pomocniki wyniku;
> - `hardware.ts` — backendy sprzętowe (WIA/TWAIN, SANE, fallback) + `HardwareService`;
> - `phone-bridge.ts` — most BT (model KDE Connect) z parowaniem QR (`StubPhoneBridge`);
> - `server.ts` — serwer `127.0.0.1` (endpoint telefonu `/pair/confirm`, `/health`);
> - `index.ts` — orkiestrator `LocalAgent` (start/stop + `ipcMain.handle`).

## Po co osobny proces (a nie kod w Electronie)

- **Izolacja uprawnień** — sterowniki skanera/drukarki, stos Bluetooth i biblioteki
  OCR wymagają natywnych zależności i czasem podwyższonych uprawnień. Trzymamy je
  poza procesem renderującym treść web (która bywa niezaufana).
- **Niezależny cykl życia** — agent może działać jako usługa systemowa i obsłużyć
  zlecenia także wtedy, gdy okno huba jest zamknięte (np. zaplanowany wydruk).
- **Jedno źródło sprzętu dla wielu klientów** — z agenta korzysta powłoka desktop,
  a w przyszłości także aplikacja web (przez ten sam lokalny endpoint).

## Topologia

```
  +------------------------+        window.danaco (contextBridge)
  |  Renderer (web hub)    |  ───────────────────────────────────┐
  +------------------------+                                       │
                                                                  ▼
  +------------------------+   ipcRenderer.invoke / ipcMain   +-----------------------+
  |  Electron: preload.ts  | ───────────────────────────────▶|  Electron: main.ts    |
  +------------------------+                                   |  (klient mostu)       |
                                                              +-----------+-----------+
                                                                          │ ws://127.0.0.1:<port>
                                                                          │ mutual-TLS (mTLS)
                                                                          ▼
                                                            +-------------------------+
                                                            |  Agent lokalny (proces) |
                                                            |  - sterowniki sprzętu   |
                                                            |  - OCR                  |
                                                            |  - most BT → telefon    |
                                                            +-----------+-------------+
                                                                        │ Bluetooth
                                                                        ▼
                                                                  📱 Telefon
```

## Kanał komunikacji: `ws://127.0.0.1` + mutual-TLS

- **Tylko pętla zwrotna** — agent nasłuchuje wyłącznie na `127.0.0.1` (nigdy na
  interfejsie publicznym). Brak ekspozycji w sieci LAN/WAN.
- **WebSocket** — dwukierunkowy: zlecenia oraz zdarzenia/postęp (np. status skanu,
  podgląd strony OCR, przychodzący SMS z telefonu).
- **Mutual-TLS** — obie strony przedstawiają certyfikaty:
  - agent generuje przy instalacji parę kluczy i samopodpisany certyfikat CA;
  - powłoka desktop otrzymuje certyfikat klienta podpisany tym CA podczas
    parowania (jednorazowy kod/parowanie lokalne);
  - dzięki mTLS żaden inny lokalny proces (np. obca strona w innej przeglądarce)
    nie podszyje się pod klienta — sam loopback to za mało.
- **Wersjonowanie protokołu** — pierwsze pole każdej ramki to wersja, aby powłoka
  i agent mogły bezpiecznie ewoluować niezależnie.

## Zakres funkcji (kontrakt mostu — patrz `DanacoAgentApi` w `preload.ts`)

| Obszar       | Metody mostu                          | Opis                                              |
|--------------|---------------------------------------|---------------------------------------------------|
| Handshake    | `ping`                                | Sprawdzenie obecności i wersji agenta (mTLS).     |
| Sprzęt       | `listDevices`                         | Wykryte skanery i drukarki.                        |
| Skanowanie   | `scan`                                | DPI, kolor, format, duplex → referencja dokumentu.|
| Druk         | `print`                               | Dokument, kopie, duplex → identyfikator zlecenia. |
| OCR          | `ocr`                                 | Rozpoznanie tekstu (PL/EN) z dokumentu.           |
| Telefon (BT) | `phoneStatus`, `phoneSendSms`         | Stan parowania i wysyłka SMS przez telefon.       |

## Most Bluetooth do telefonu

- Agent paruje się z telefonem (profil BT) i pełni rolę bramki: pozwala hubowi
  m.in. wysłać SMS, sprawdzić stan połączenia, a docelowo odbierać powiadomienia.
- Operacje na telefonie zawsze przechodzą przez agenta (nie przez renderer) i są
  logowane lokalnie do audytu.

## Bezpieczeństwo — zasady

1. Renderer NIE rozmawia z agentem bezpośrednio — wyłącznie przez `window.danaco`
   → preload → proces główny → mTLS WebSocket.
2. Osadzone, niezaufane strony ("przeglądarka w hubie", `browser-view.ts`) **nie
   dostają** mostu `window.danaco`.
3. Agent waliduje każde zlecenie (schemat + limity), a pliki przyjmuje/zwraca przez
   katalog kwarantanny z kontrolą rozszerzeń i rozmiaru.
4. Brak nasłuchu poza `127.0.0.1`; klucze i certyfikaty trzymane w magazynie
   poświadczeń systemu operacyjnego.

## Stan obecny vs. docelowy

Zrobione:
- `preload.ts` woła realne `ipcRenderer.invoke(IpcChannels.agent*)` (koniec stubów w preloadzie);
- `main.ts` startuje `LocalAgent` i rejestruje `ipcMain.handle` dla wszystkich kanałów;
- serwer lokalny nasłuchuje wyłącznie na `127.0.0.1` (twarda blokada żądań spoza loopbacku);
- wybór backendu sprzętu wg `process.platform`; walidacja DPI/format/kopie/E.164;
- parowanie telefonu: token + endpoint (do QR) + potwierdzenie przez `/pair/confirm`.

Do podpięcia (realny sprzęt/transport):
1. `hardware.ts` — ciała `scan/print/listDevices` dla WIA/TWAIN (Win) i SANE/CUPS (Linux) przez `child_process`/moduł natywny; OCR przez lokalny silnik (np. Tesseract).
2. `phone-bridge.ts` — realny transport BT/lokalny (`sendSms`, `sendFile`, zdarzenia push do `agentEvent`).
3. Docelowo wydzielić agenta do osobnej binarki (usługa systemowa) i zastąpić kanał in-process WebSocketem `ws://127.0.0.1` z mutual-TLS (sekcja powyżej) — kontrakt `AgentResult`/`IpcChannels` pozostaje bez zmian.
