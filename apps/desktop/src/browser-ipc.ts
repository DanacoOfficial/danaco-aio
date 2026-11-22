// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — rejestracja handlerów IPC przeglądarki w hubie.
 *
 * Łączy `HubBrowserManager` z kanałami IPC (patrz `ipc.ts`) i wypycha stan kart
 * do renderera (kanał `browserTabUpdated`), aby pasek adresu/kart był świeży.
 *
 * Wołane raz z `main.ts` po utworzeniu okna huba.
 */

import { ipcMain } from 'electron';
import type { BrowserWindow, Rectangle } from 'electron';
import { IpcChannels } from './ipc.js';
import { HubBrowserManager } from './browser-view.js';
import type { HubTabState } from './browser-view.js';

/** Domyślny obszar przeglądarki, gdy renderer jeszcze nie podał układu. */
const DEFAULT_BOUNDS: Rectangle = { x: 0, y: 96, width: 1440, height: 804 };

/**
 * Tworzy menedżer przeglądarki dla okna i rejestruje handlery IPC.
 * Zwraca menedżer (do sprzątania przy zamykaniu okna).
 */
export function registerBrowserIpc(window: BrowserWindow): HubBrowserManager {
  const pushState = (tabs: HubTabState[]): void => {
    if (!window.isDestroyed()) {
      window.webContents.send(IpcChannels.browserTabUpdated, tabs);
    }
  };

  const manager = new HubBrowserManager(window, DEFAULT_BOUNDS, pushState);

  ipcMain.handle(IpcChannels.browserOpenTab, (_e, url: string, bounds?: Rectangle) =>
    manager.openTab({ url, bounds: bounds ?? DEFAULT_BOUNDS }),
  );
  ipcMain.handle(IpcChannels.browserCloseTab, (_e, id: string) => manager.closeTab(id));
  ipcMain.handle(IpcChannels.browserActivateTab, (_e, id: string) => manager.activate(id));
  ipcMain.handle(IpcChannels.browserListTabs, () => manager.listTabs());
  ipcMain.handle(IpcChannels.browserNavigate, (_e, url: string, id?: string) =>
    manager.navigate(url, id ?? null),
  );
  ipcMain.handle(IpcChannels.browserBack, (_e, id?: string) => manager.back(id ?? null));
  ipcMain.handle(IpcChannels.browserForward, (_e, id?: string) => manager.forward(id ?? null));
  ipcMain.handle(IpcChannels.browserReload, (_e, id?: string) => manager.reload(id ?? null));
  ipcMain.handle(IpcChannels.browserStop, (_e, id?: string) => manager.stop(id ?? null));
  ipcMain.handle(IpcChannels.browserSetBounds, (_e, bounds: Rectangle) => manager.setBounds(bounds));
  ipcMain.handle(IpcChannels.browserSetVisible, (_e, visible: boolean) => manager.setVisible(visible));

  return manager;
}

/** Wyrejestrowuje handlery IPC przeglądarki (przy zamykaniu okna). */
export function unregisterBrowserIpc(): void {
  for (const ch of [
    IpcChannels.browserOpenTab,
    IpcChannels.browserCloseTab,
    IpcChannels.browserActivateTab,
    IpcChannels.browserListTabs,
    IpcChannels.browserNavigate,
    IpcChannels.browserBack,
    IpcChannels.browserForward,
    IpcChannels.browserReload,
    IpcChannels.browserStop,
    IpcChannels.browserSetBounds,
    IpcChannels.browserSetVisible,
  ]) {
    ipcMain.removeHandler(ch);
  }
}
