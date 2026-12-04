// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: typy domenowe i kontrakty zleceń.
 *
 * Definiuje kształt zleceń sprzętowych (skan/druk/OCR) oraz mostu BT do telefonu.
 * Współdzielone przez backendy sprzętowe (per-platforma), serwer lokalny i preload.
 */

import type { AgentResult } from '../ipc.js';

export type { AgentResult };

/** Rozpoznana platforma hosta — decyduje o wyborze backendu sprzętowego. */
export type HostPlatform = 'win32' | 'linux' | 'darwin' | 'unknown';

/** Rodzaj urządzenia sprzętowego. */
export type DeviceKind = 'scanner' | 'printer';

/** Wykryte urządzenie sprzętowe. */
export interface HardwareDevice {
  /** Stabilny identyfikator urządzenia (zależny od backendu). */
  id: string;
  kind: DeviceKind;
  /** Nazwa prezentowana użytkownikowi. */
  name: string;
  /** Czy urządzenie jest aktualnie dostępne (online). */
  available: boolean;
  /** Backend, który zgłosił urządzenie, np. 'wia' | 'twain' | 'sane' | 'cups'. */
  backend: string;
}

/** Parametry zlecenia skanowania. */
export interface ScanRequest {
  deviceId?: string;
  dpi?: number;
  color?: 'color' | 'gray' | 'mono';
  format?: 'pdf' | 'png' | 'jpeg' | 'tiff';
  duplex?: boolean;
}

/** Wynik skanowania — referencja do dokumentu w katalogu kwarantanny. */
export interface ScanResult {
  documentRef: string;
  pages: number;
  format: string;
}

/** Parametry zlecenia druku. */
export interface PrintRequest {
  deviceId?: string;
  /** Ścieżka po stronie agenta albo dane base64 (data:...). */
  documentRef: string;
  copies?: number;
  duplex?: boolean;
}

/** Wynik zlecenia druku. */
export interface PrintResult {
  jobId: string;
}

/** Parametry zlecenia OCR. */
export interface OcrRequest {
  documentRef: string;
  languages?: string[];
}

/** Wynik OCR. */
export interface OcrResult {
  text: string;
  confidence?: number;
}

/**
 * Backend sprzętowy — jeden na platformę (WIA/TWAIN, SANE, CUPS…).
 * Implementacje deklarują które operacje obsługują; brak obsługi zwraca
 * 'not_implemented_on_this_host' z zachowaniem struktury komendy.
 */
export interface HardwareBackend {
  /** Nazwa backendu (do logów i pola `backend` urządzeń). */
  readonly name: string;
  /** Czy backend nadaje się do uruchomienia na bieżącym hoście. */
  isSupported(): boolean;
  listDevices(): Promise<AgentResult<HardwareDevice[]>>;
  scan(req: ScanRequest): Promise<AgentResult<ScanResult>>;
  print(req: PrintRequest): Promise<AgentResult<PrintResult>>;
  ocr(req: OcrRequest): Promise<AgentResult<OcrResult>>;
}

// --- Most Bluetooth do telefonu ---

/** Stan połączenia z telefonem. */
export interface PhoneStatus {
  paired: boolean;
  connected: boolean;
  deviceName?: string;
  /** Możliwości zgłoszone przez telefon po sparowaniu. */
  capabilities?: PhoneCapability[];
}

/** Możliwości mostu telefonu (wzorowane na KDE Connect). */
export type PhoneCapability = 'notifications' | 'sms' | 'files' | 'battery' | 'clipboard';

/** Inicjacja parowania — agent zwraca ładunek do zakodowania w kodzie QR. */
export interface PhonePairResult {
  /** Token parowania do osadzenia w kodzie QR pokazanym na telefonie. */
  pairingToken: string;
  /** Adres lokalnego kanału agenta dla telefonu (host:port). */
  endpoint: string;
  /** Czas ważności tokenu (ms epoch). */
  expiresAt: number;
}

/** Zlecenie wysłania SMS przez telefon. */
export interface PhoneSmsRequest {
  /** Numer odbiorcy w formacie E.164. */
  to: string;
  body: string;
}

/** Zlecenie wysłania pliku do telefonu. */
export interface PhoneFileRequest {
  /** Ścieżka pliku po stronie agenta (katalog kwarantanny). */
  documentRef: string;
  /** Opcjonalna nazwa docelowa na telefonie. */
  fileName?: string;
}

/**
 * Most BT do telefonu — interfejs protokołu (parowanie + komendy).
 * Implementacja referencyjna jest stubem ze stanem (status parowania trzymany
 * w pamięci), gotowym do podpięcia realnego stosu BT.
 */
export interface PhoneBridge {
  readonly name: string;
  status(): Promise<AgentResult<PhoneStatus>>;
  pair(): Promise<AgentResult<PhonePairResult>>;
  sendSms(req: PhoneSmsRequest): Promise<AgentResult<{ messageId: string }>>;
  sendFile(req: PhoneFileRequest): Promise<AgentResult<{ transferId: string }>>;
}
