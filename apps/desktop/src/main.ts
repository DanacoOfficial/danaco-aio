// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — proces główny powłoki desktop (Electron).
 *
 * Rola: hub aplikacji. Okno główne ładuje aplikację web (front Danaco AiO),
 * domyślnie http://127.0.0.1:5174 (dev) lub adres produkcyjny przekazany przez
 * zmienną środowiskową APP_URL. Powłoka dostarcza:
 *   - bezpieczny kontekst renderowania (contextIsolation + brak nodeIntegration),
 *   - most IPC do agenta lokalnego (preload.ts) — sprzęt biurowy i telefon BT,
 *   - szkielet "przeglądarki w hubie" (browser-view.ts) do osadzania stron.
 *
 * UWAGA bezpieczeństwo: cała powierzchnia natywna (Node.js, sprzęt) jest
 * odcięta od treści web. Renderer komunikuje się wyłącznie przez wąskie,
 * zwalidowane API wystawione w preload (window.danaco).
 */

import { app, BrowserWindow, Menu, shell, session } from 'electron';
import type { MenuItemConstructorOptions } from 'electron';
import * as path from 'node:path';
import { LocalAgent } from './local-agent/index.js';
import { registerBrowserIpc, unregisterBrowserIpc } from './browser-ipc.js';
import type { HubBrowserManager } from './browser-view.js';

/** Adres aplikacji web ładowanej w hubie. Domyślnie dev-serwer Vite. */
const APP_URL = process.env.APP_URL ?? 'http://127.0.0.1:5174';

/** Czy działamy w trybie deweloperskim (otwiera DevTools, łagodniejszy CSP-debug). */
const IS_DEV = !app.isPackaged;

/** Referencja do okna głównego (zapobiega usunięciu przez GC). */
let mainWindow: BrowserWindow | null = null;

/** Agent lokalny (sprzęt + telefon). Jedna instancja na proces główny. */
let localAgent: LocalAgent | null = null;

/** Menedżer przeglądarki w hubie dla okna głównego. */
let hubBrowser: HubBrowserManager | null = null;

/**
 * Zwraca listę originów, którym wolno załadować się jako treść główna huba.
 * Wszystko spoza tej listy otwieramy w zewnętrznej przeglądarce systemowej —
 * to chroni przed przejęciem okna aplikacji przez obcą stronę.
 */
function allowedAppOrigins(): string[] {
  const origins = new Set<string>();
  try {
    origins.add(new URL(APP_URL).origin);
  } catch {
    // Niepoprawny APP_URL — zostanie zalogowany przy próbie ładowania.
  }
  return [...origins];
}

/** Tworzy okno główne huba z bezpieczną konfiguracją. */
function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0C1F14', // marka: ciemna zieleń
    title: 'Danaco AiO',
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      // Bezpieczeństwo: izolacja kontekstu + brak integracji Node w rendererze.
      contextIsolation: true,
      nodeIntegration: false,
      // UWAGA: sandbox wyłączony WYŁĄCZNIE dla okna huba, bo preload (most IPC)
      // wymaga zaimportowania lokalnego modułu kontraktu kanałów (`ipc.js`),
      // czego sandboxowany preload bez bundlera nie obsługuje. Renderer huba
      // ładuje wyłącznie zaufaną aplikację web (APP_URL); izolacja kontekstu i
      // brak nodeIntegration nadal odcinają stronę od Node. Osadzone, NIEZAUFANE
      // strony („przeglądarka w hubie”) działają z pełnym sandboxem (browser-view.ts).
      sandbox: false,
      webviewTag: false,
      // Most IPC udostępniany rendererowi (window.danaco).
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Pokazujemy okno dopiero gdy treść jest gotowa (brak białego błysku).
  win.once('ready-to-show', () => win.show());

  // Linki z target=_blank / window.open kierujemy do przeglądarki systemowej,
  // nie pozwalamy otwierać nowych okien Electron na obce treści.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  // Blokujemy nawigację okna głównego poza dozwolone originy aplikacji.
  const allowed = allowedAppOrigins();
  win.webContents.on('will-navigate', (event, url) => {
    try {
      if (!allowed.includes(new URL(url).origin)) {
        event.preventDefault();
        void shell.openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  void win.loadURL(APP_URL).catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.error('[danaco-desktop] Nie udało się załadować APP_URL:', APP_URL, err);
  });

  if (IS_DEV) {
    win.webContents.openDevTools({ mode: 'detach' });
  }

  // Przeglądarka w hubie: rejestrujemy handlery IPC i menedżer kart dla okna.
  // (Karty otwiera UI huba przez window.danaco.browser; tu nie tworzymy żadnej.)
  hubBrowser = registerBrowserIpc(win);
  win.on('closed', () => {
    hubBrowser?.destroy();
    hubBrowser = null;
    unregisterBrowserIpc();
  });

  return win;
}

/**
 * Konfiguruje nagłówki bezpieczeństwa i uprawnienia sesji.
 * Domyślnie odmawiamy wrażliwych uprawnień (kamera, mikrofon, geolokalizacja) —
 * agent lokalny obsługuje sprzęt osobnym, zaufanym kanałem (mutual-TLS WS).
 */
function hardenSession(): void {
  const ses = session.defaultSession;

  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    // Lista uprawnień świadomie dopuszczanych w hubie (na razie pusta).
    const allowedPermissions = new Set<string>(['clipboard-read', 'clipboard-sanitized-write']);
    callback(allowedPermissions.has(permission));
  });
}

/** Buduje menu aplikacji (po polsku). */
function buildMenu(): void {
  const isMac = process.platform === 'darwin';

  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'Danaco AiO',
            submenu: [
              { role: 'about' as const, label: 'O programie Danaco AiO' },
              { type: 'separator' as const },
              { role: 'hide' as const, label: 'Ukryj' },
              { role: 'hideOthers' as const, label: 'Ukryj pozostałe' },
              { role: 'unhide' as const, label: 'Pokaż wszystkie' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: 'Zakończ' },
            ],
          } as MenuItemConstructorOptions,
        ]
      : []),
    {
      label: 'Plik',
      submenu: [isMac ? { role: 'close', label: 'Zamknij okno' } : { role: 'quit', label: 'Zakończ' }],
    },
    {
      label: 'Edycja',
      submenu: [
        { role: 'undo', label: 'Cofnij' },
        { role: 'redo', label: 'Ponów' },
        { type: 'separator' },
        { role: 'cut', label: 'Wytnij' },
        { role: 'copy', label: 'Kopiuj' },
        { role: 'paste', label: 'Wklej' },
        { role: 'selectAll', label: 'Zaznacz wszystko' },
      ],
    },
    {
      label: 'Widok',
      submenu: [
        { role: 'reload', label: 'Odśwież' },
        { role: 'forceReload', label: 'Wymuś odświeżenie' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Domyślne powiększenie' },
        { role: 'zoomIn', label: 'Powiększ' },
        { role: 'zoomOut', label: 'Pomniejsz' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pełny ekran' },
        ...(IS_DEV ? [{ role: 'toggleDevTools' as const, label: 'Narzędzia deweloperskie' }] : []),
      ],
    },
    {
      label: 'Okno',
      submenu: [
        { role: 'minimize', label: 'Minimalizuj' },
        { role: 'zoom', label: 'Powiększ okno' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Pojedyncza instancja aplikacji — drugie uruchomienie aktywuje istniejące okno.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(async () => {
    hardenSession();
    buildMenu();

    // Agent lokalny (sprzęt + telefon): start przed oknem, by IPC był gotowy.
    localAgent = new LocalAgent();
    try {
      await localAgent.start();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[danaco-desktop] Nie udało się uruchomić agenta lokalnego:', err);
    }

    mainWindow = createMainWindow();

    app.on('activate', () => {
      // macOS: odtworzenie okna po kliknięciu w doku.
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    // Na nie-macOS zamykamy aplikację po zamknięciu ostatniego okna.
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    // Zatrzymanie agenta lokalnego (serwer 127.0.0.1) przy zamykaniu.
    void localAgent?.stop();
    localAgent = null;
  });
}
