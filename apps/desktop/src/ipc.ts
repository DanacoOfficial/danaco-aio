// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — wspólny kontrakt kanałów IPC powłoki desktop.
 *
 * Ten moduł jest JEDYNYM źródłem prawdy dla nazw kanałów `ipcMain.handle` /
 * `ipcRenderer.invoke`. Importują go zarówno proces główny (`main.ts` rejestruje
 * handlery), jak i preload (`preload.ts` woła kanały). Dzięki temu literówka w
 * nazwie kanału jest błędem kompilacji, a nie cichą awarią w czasie działania.
 *
 * UWAGA: ten plik nie może importować niczego z `electron` ani z Node — jest
 * współdzielony przez kontekst preload (piaskownica) i proces główny.
 */

/** Ujednolicony wynik operacji mostu agenta lokalnego / przeglądarki. */
export interface AgentResult<T = unknown> {
  ok: boolean;
  /** Kod stanu maszynowy, np. 'ok' | 'not_implemented' | 'agent_unavailable'. */
  code: AgentResultCode;
  /** Komunikat dla UI (po polsku). */
  message?: string;
  /** Dane wyniku (gdy ok === true). */
  data?: T;
}

/** Skończony zbiór kodów wyniku — UI mapuje je na komunikaty/zachowania. */
export type AgentResultCode =
  | 'ok'
  | 'not_implemented'
  | 'not_implemented_on_this_host'
  | 'agent_unavailable'
  | 'not_paired'
  | 'invalid_request'
  | 'device_not_found'
  | 'internal_error';

/** Nazwy kanałów IPC. Prefiks grupuje obszar (agent: / browser:). */
export const IpcChannels = {
  // --- Agent lokalny (sprzęt + telefon) ---
  agentPing: 'agent:ping',
  agentListDevices: 'agent:listDevices',
  agentScan: 'agent:scan',
  agentPrint: 'agent:print',
  agentOcr: 'agent:ocr',
  agentPhoneStatus: 'agent:phoneStatus',
  agentPhonePair: 'agent:phonePair',
  agentPhoneSendSms: 'agent:phoneSendSms',
  agentPhoneSendFile: 'agent:phoneSendFile',

  // --- Przeglądarka w hubie ---
  browserOpenTab: 'browser:openTab',
  browserCloseTab: 'browser:closeTab',
  browserActivateTab: 'browser:activateTab',
  browserListTabs: 'browser:listTabs',
  browserNavigate: 'browser:navigate',
  browserBack: 'browser:back',
  browserForward: 'browser:forward',
  browserReload: 'browser:reload',
  browserStop: 'browser:stop',
  browserSetBounds: 'browser:setBounds',
  browserSetVisible: 'browser:setVisible',

  // --- Zdarzenia z procesu głównego do renderera (ipcRenderer.on) ---
  browserTabUpdated: 'browser:tabUpdated', // push: zmiana stanu karty
  agentEvent: 'agent:event', // push: zdarzenia agenta (np. przychodzący SMS)
} as const;

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels];
