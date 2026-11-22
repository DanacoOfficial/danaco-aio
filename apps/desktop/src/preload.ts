// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — preload (most IPC powłoki desktop).
 *
 * Wystawia rendererowi (zaufanej aplikacji web huba) wąskie, zwalidowane API
 * pod `window.danaco`. To JEDYNY kanał, którym front sięga do:
 *   - agenta lokalnego (skaner, drukarka, OCR, most Bluetooth do telefonu),
 *   - przeglądarki w hubie (karty, nawigacja, pasek adresu).
 *
 * BEZPIECZEŃSTWO:
 *   - contextBridge.exposeInMainWorld — żaden obiekt Node/Electron nie wycieka
 *     do kontekstu strony; renderer widzi wyłącznie poniższe funkcje;
 *   - każda metoda przechodzi przez ipcRenderer.invoke(<kanał>) → proces główny;
 *   - osadzone, niezaufane strony („przeglądarka w hubie”) NIE dostają tego
 *     preload, więc nie widzą `window.danaco`.
 */

import { contextBridge, ipcRenderer } from 'electron';
import { IpcChannels } from './ipc.js';
import type { AgentResult } from './ipc.js';

export type { AgentResult };

// --- Typy zleceń agenta (powtórzone tu, by preload był samowystarczalny w typach) ---

export interface ScanRequest {
  deviceId?: string;
  dpi?: number;
  color?: 'color' | 'gray' | 'mono';
  format?: 'pdf' | 'png' | 'jpeg' | 'tiff';
  duplex?: boolean;
}

export interface PrintRequest {
  deviceId?: string;
  documentRef: string;
  copies?: number;
  duplex?: boolean;
}

export interface OcrRequest {
  documentRef: string;
  languages?: string[];
}

export interface PhoneSmsRequest {
  to: string;
  body: string;
}

export interface PhoneFileRequest {
  documentRef: string;
  fileName?: string;
}

export interface HardwareDevice {
  id: string;
  kind: 'scanner' | 'printer';
  name: string;
  available: boolean;
  backend: string;
}

export interface PhoneStatus {
  paired: boolean;
  connected: boolean;
  deviceName?: string;
  capabilities?: Array<'notifications' | 'sms' | 'files' | 'battery' | 'clipboard'>;
}

export interface PhonePairResult {
  pairingToken: string;
  endpoint: string;
  expiresAt: number;
}

/** Kontrakt API agenta lokalnego (window.danaco.agent). */
export interface DanacoAgentApi {
  ping(): Promise<AgentResult<{ version: string; host: string }>>;
  listDevices(): Promise<AgentResult<HardwareDevice[]>>;
  scan(req: ScanRequest): Promise<AgentResult<{ documentRef: string; pages: number; format: string }>>;
  print(req: PrintRequest): Promise<AgentResult<{ jobId: string }>>;
  ocr(req: OcrRequest): Promise<AgentResult<{ text: string; confidence?: number }>>;
  phoneStatus(): Promise<AgentResult<PhoneStatus>>;
  phonePair(): Promise<AgentResult<PhonePairResult>>;
  phoneSendSms(req: PhoneSmsRequest): Promise<AgentResult<{ messageId: string }>>;
  phoneSendFile(req: PhoneFileRequest): Promise<AgentResult<{ transferId: string }>>;
}

// --- Typy przeglądarki w hubie ---

export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HubTabState {
  id: string;
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  active: boolean;
}

/** Kontrakt API przeglądarki w hubie (window.danaco.browser). */
export interface DanacoBrowserApi {
  openTab(url: string, bounds?: Rectangle): Promise<string>;
  closeTab(id: string): Promise<void>;
  activateTab(id: string): Promise<void>;
  listTabs(): Promise<HubTabState[]>;
  navigate(url: string, id?: string): Promise<void>;
  back(id?: string): Promise<void>;
  forward(id?: string): Promise<void>;
  reload(id?: string): Promise<void>;
  stop(id?: string): Promise<void>;
  setBounds(bounds: Rectangle): Promise<void>;
  setVisible(visible: boolean): Promise<void>;
  /** Subskrypcja zmian stanu kart (pasek adresu/kart). Zwraca funkcję odpięcia. */
  onTabsChanged(listener: (tabs: HubTabState[]) => void): () => void;
}

/** Pełne API wystawiane do window.danaco. */
export interface DanacoBridge {
  readonly platform: 'electron';
  agent: DanacoAgentApi;
  browser: DanacoBrowserApi;
}

const agent: DanacoAgentApi = {
  ping: () => ipcRenderer.invoke(IpcChannels.agentPing),
  listDevices: () => ipcRenderer.invoke(IpcChannels.agentListDevices),
  scan: (req) => ipcRenderer.invoke(IpcChannels.agentScan, req),
  print: (req) => ipcRenderer.invoke(IpcChannels.agentPrint, req),
  ocr: (req) => ipcRenderer.invoke(IpcChannels.agentOcr, req),
  phoneStatus: () => ipcRenderer.invoke(IpcChannels.agentPhoneStatus),
  phonePair: () => ipcRenderer.invoke(IpcChannels.agentPhonePair),
  phoneSendSms: (req) => ipcRenderer.invoke(IpcChannels.agentPhoneSendSms, req),
  phoneSendFile: (req) => ipcRenderer.invoke(IpcChannels.agentPhoneSendFile, req),
};

const browser: DanacoBrowserApi = {
  openTab: (url, bounds) => ipcRenderer.invoke(IpcChannels.browserOpenTab, url, bounds),
  closeTab: (id) => ipcRenderer.invoke(IpcChannels.browserCloseTab, id),
  activateTab: (id) => ipcRenderer.invoke(IpcChannels.browserActivateTab, id),
  listTabs: () => ipcRenderer.invoke(IpcChannels.browserListTabs),
  navigate: (url, id) => ipcRenderer.invoke(IpcChannels.browserNavigate, url, id),
  back: (id) => ipcRenderer.invoke(IpcChannels.browserBack, id),
  forward: (id) => ipcRenderer.invoke(IpcChannels.browserForward, id),
  reload: (id) => ipcRenderer.invoke(IpcChannels.browserReload, id),
  stop: (id) => ipcRenderer.invoke(IpcChannels.browserStop, id),
  setBounds: (bounds) => ipcRenderer.invoke(IpcChannels.browserSetBounds, bounds),
  setVisible: (visible) => ipcRenderer.invoke(IpcChannels.browserSetVisible, visible),
  onTabsChanged: (listener) => {
    const handler = (_e: unknown, tabs: HubTabState[]): void => listener(tabs);
    ipcRenderer.on(IpcChannels.browserTabUpdated, handler);
    return () => ipcRenderer.removeListener(IpcChannels.browserTabUpdated, handler);
  },
};

const bridge: DanacoBridge = {
  platform: 'electron',
  agent,
  browser,
};

// Ekspozycja mostu do kontekstu strony (tylko zaufana aplikacja web huba).
contextBridge.exposeInMainWorld('danaco', bridge);
