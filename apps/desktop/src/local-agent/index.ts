// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: orkiestrator (proces w `main`).
 *
 * Spina backend sprzętowy (skan/druk/OCR), most BT do telefonu i serwer lokalny,
 * a następnie rejestruje handlery IPC, przez które renderer (via preload) sięga
 * do agenta. To jest punkt wejścia agenta dla `main.ts`.
 *
 * Renderer NIGDY nie rozmawia z agentem bezpośrednio — wyłącznie:
 *   window.danaco.agent → preload (ipcRenderer.invoke) → tu (ipcMain.handle).
 */

import { ipcMain } from 'electron';
import { IpcChannels } from '../ipc.js';
import type { AgentResult } from '../ipc.js';
import { HardwareService } from './hardware.js';
import { StubPhoneBridge } from './phone-bridge.js';
import { LocalAgentServer } from './server.js';
import { hostDescription, ok, fail } from './platform.js';
import type {
  OcrRequest,
  PhoneFileRequest,
  PhoneSmsRequest,
  PrintRequest,
  ScanRequest,
} from './types.js';

/** Wersja protokołu agenta (do handshake i ewolucji). */
const AGENT_VERSION = '0.1.0';

/** Zawija handler tak, by błędy nie wyciekały surowo do renderera. */
async function guarded<T>(label: string, fn: () => Promise<AgentResult<T>>): Promise<AgentResult<T>> {
  try {
    return await fn();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(`[danaco-agent] Błąd operacji „${label}”:`, err);
    return fail('internal_error', 'Wewnętrzny błąd agenta lokalnego.');
  }
}

/**
 * Agent lokalny — cykl życia (start/stop) + rejestracja IPC.
 * Tworzony i uruchamiany przez `main.ts` po `app.whenReady()`.
 */
export class LocalAgent {
  private readonly hardware = new HardwareService();
  private phone: StubPhoneBridge | null = null;
  private server: LocalAgentServer | null = null;
  private started = false;

  /** Uruchamia serwer lokalny i przygotowuje most telefonu. */
  async start(): Promise<void> {
    if (this.started) return;
    // Most telefonu potrzebuje endpointu serwera → najpierw start serwera.
    const tmpPhonePlaceholder = new StubPhoneBridge('');
    const server = new LocalAgentServer(tmpPhonePlaceholder);
    const port = await server.start();
    // Po poznaniu portu tworzymy właściwy most z poprawnym endpointem.
    const phone = new StubPhoneBridge(`127.0.0.1:${port}`);
    // Podmieniamy most używany przez serwer (telefon potwierdza parowanie tu).
    const realServer = new LocalAgentServer(phone);
    await server.stop();
    await realServer.start(port).catch(() => realServer.start(0));
    this.phone = phone;
    this.server = realServer;
    this.registerIpc();
    this.started = true;
    // eslint-disable-next-line no-console
    console.log(
      `[danaco-agent] Uruchomiony. Host: ${hostDescription()}; backend sprzętu: ${this.hardware.backendName}; endpoint: ${realServer.endpoint}`,
    );
  }

  /** Zatrzymuje serwer i wyrejestrowuje handlery IPC. */
  async stop(): Promise<void> {
    if (!this.started) return;
    this.unregisterIpc();
    await this.server?.stop();
    this.server = null;
    this.phone = null;
    this.started = false;
  }

  private registerIpc(): void {
    const phone = (): StubPhoneBridge => {
      if (!this.phone) throw new Error('agent_not_started');
      return this.phone;
    };

    ipcMain.handle(IpcChannels.agentPing, () =>
      guarded('ping', async () => ok({ version: AGENT_VERSION, host: hostDescription() })),
    );

    ipcMain.handle(IpcChannels.agentListDevices, () =>
      guarded('listDevices', () => this.hardware.listDevices()),
    );

    ipcMain.handle(IpcChannels.agentScan, (_e, req: ScanRequest) =>
      guarded('scan', () => this.hardware.scan(req ?? {})),
    );

    ipcMain.handle(IpcChannels.agentPrint, (_e, req: PrintRequest) =>
      guarded('print', () => this.hardware.print(req)),
    );

    ipcMain.handle(IpcChannels.agentOcr, (_e, req: OcrRequest) =>
      guarded('ocr', () => this.hardware.ocr(req)),
    );

    ipcMain.handle(IpcChannels.agentPhoneStatus, () =>
      guarded('phoneStatus', () => phone().status()),
    );

    ipcMain.handle(IpcChannels.agentPhonePair, () =>
      guarded('phonePair', () => phone().pair()),
    );

    ipcMain.handle(IpcChannels.agentPhoneSendSms, (_e, req: PhoneSmsRequest) =>
      guarded('phoneSendSms', () => phone().sendSms(req)),
    );

    ipcMain.handle(IpcChannels.agentPhoneSendFile, (_e, req: PhoneFileRequest) =>
      guarded('phoneSendFile', () => phone().sendFile(req)),
    );
  }

  private unregisterIpc(): void {
    for (const ch of [
      IpcChannels.agentPing,
      IpcChannels.agentListDevices,
      IpcChannels.agentScan,
      IpcChannels.agentPrint,
      IpcChannels.agentOcr,
      IpcChannels.agentPhoneStatus,
      IpcChannels.agentPhonePair,
      IpcChannels.agentPhoneSendSms,
      IpcChannels.agentPhoneSendFile,
    ]) {
      ipcMain.removeHandler(ch);
    }
  }
}

export * from './types.js';
