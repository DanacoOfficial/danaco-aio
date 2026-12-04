// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: backendy sprzętowe (skan / druk / OCR).
 *
 * Architektura: jeden `HardwareBackend` na platformę. Wybór backendu następuje
 * automatycznie na podstawie wykrytej platformy. Każdy backend ma realną
 * STRUKTURĘ komend i walidację wejścia; tam gdzie brak sprzętu/sterownika,
 * zwraca `not_implemented_on_this_host` — bez wyjątków, z zachowaniem kontraktu.
 *
 * Realne wdrożenie podmieni ciało metod na wywołania:
 *   - Windows: WIA (skan) / spooler druku, opcjonalnie TWAIN;
 *   - Linux:   SANE (`scanimage`) / CUPS (`lp`, `lpstat`);
 *   - OCR:     lokalny silnik (np. Tesseract) w katalogu kwarantanny.
 */

import { randomUUID } from 'node:crypto';
import { detectPlatform, notOnThisHost, ok, fail } from './platform.js';
import type {
  AgentResult,
  HardwareBackend,
  HardwareDevice,
  HostPlatform,
  OcrRequest,
  OcrResult,
  PrintRequest,
  PrintResult,
  ScanRequest,
  ScanResult,
} from './types.js';

/** Waliduje minimalnie zlecenie skanowania (DPI/format w sensownych granicach). */
function validateScan(req: ScanRequest): string | null {
  if (req.dpi != null && (req.dpi < 50 || req.dpi > 4800)) {
    return 'DPI poza zakresem 50–4800.';
  }
  if (req.format && !['pdf', 'png', 'jpeg', 'tiff'].includes(req.format)) {
    return 'Nieobsługiwany format skanu.';
  }
  return null;
}

/** Waliduje minimalnie zlecenie druku. */
function validatePrint(req: PrintRequest): string | null {
  if (!req.documentRef || typeof req.documentRef !== 'string') {
    return 'Brak referencji dokumentu do druku.';
  }
  if (req.copies != null && (req.copies < 1 || req.copies > 999)) {
    return 'Liczba kopii poza zakresem 1–999.';
  }
  return null;
}

/**
 * Bazowy backend „brak sprzętu na tym hoście”.
 * Pełni rolę implementacji domyślnej i wzorca dla backendów platformowych:
 * cała struktura komend działa, operacje zwracają `not_implemented_on_this_host`.
 */
abstract class BaseHardwareBackend implements HardwareBackend {
  abstract readonly name: string;
  abstract isSupported(): boolean;

  async listDevices(): Promise<AgentResult<HardwareDevice[]>> {
    // Brak realnego wykrywania — zwracamy pustą, poprawną listę.
    return ok<HardwareDevice[]>([]);
  }

  async scan(req: ScanRequest): Promise<AgentResult<ScanResult>> {
    const err = validateScan(req);
    if (err) return fail('invalid_request', err);
    return notOnThisHost('skanowanie');
  }

  async print(req: PrintRequest): Promise<AgentResult<PrintResult>> {
    const err = validatePrint(req);
    if (err) return fail('invalid_request', err);
    return notOnThisHost('druk');
  }

  async ocr(req: OcrRequest): Promise<AgentResult<OcrResult>> {
    if (!req.documentRef) return fail('invalid_request', 'Brak dokumentu do OCR.');
    return notOnThisHost('OCR');
  }
}

/**
 * Windows: skan przez WIA (Windows Image Acquisition), z opcją TWAIN.
 * Druk przez systemowy spooler. Struktura komend gotowa; realne wywołania
 * (np. PowerShell WIA / natywny moduł) do podpięcia.
 */
class WindowsHardwareBackend extends BaseHardwareBackend {
  readonly name = 'wia';
  isSupported(): boolean {
    return detectPlatform() === 'win32';
  }
  // listDevices(): docelowo enumeracja WIA + lista drukarek spoolera.
  // scan(): docelowo WIA acquire → zapis do kwarantanny.
  // print(): docelowo wysyłka do drukarki przez spooler.
}

/**
 * Linux: skan przez SANE (`scanimage`), druk przez CUPS (`lp`/`lpstat`).
 * Struktura komend gotowa; realne wywołania CLI do podpięcia (spawn).
 */
class LinuxHardwareBackend extends BaseHardwareBackend {
  readonly name = 'sane';
  isSupported(): boolean {
    return detectPlatform() === 'linux';
  }
  // listDevices(): docelowo `scanimage -L` + `lpstat -p`.
  // scan(): docelowo `scanimage --device ... --resolution ...`.
  // print(): docelowo `lp -d <printer> -n <copies> <file>`.
}

/** macOS / inne: brak dedykowanego backendu — fallback z poprawnym kontraktem. */
class FallbackHardwareBackend extends BaseHardwareBackend {
  readonly name = 'fallback';
  isSupported(): boolean {
    return true;
  }
}

/** Zwraca backend właściwy dla bieżącej platformy. */
export function selectHardwareBackend(platform: HostPlatform = detectPlatform()): HardwareBackend {
  const candidates: HardwareBackend[] = [
    new WindowsHardwareBackend(),
    new LinuxHardwareBackend(),
  ];
  const match = candidates.find((b) => b.isSupported());
  void platform;
  return match ?? new FallbackHardwareBackend();
}

/**
 * Usługa sprzętowa agenta — cienka fasada nad wybranym backendem.
 * Dodaje identyfikatory zleceń i jest punktem wstrzyknięcia logiki wspólnej
 * (kwarantanna, limity, audyt) niezależnej od platformy.
 */
export class HardwareService {
  private readonly backend: HardwareBackend;

  constructor(backend: HardwareBackend = selectHardwareBackend()) {
    this.backend = backend;
  }

  get backendName(): string {
    return this.backend.name;
  }

  listDevices(): Promise<AgentResult<HardwareDevice[]>> {
    return this.backend.listDevices();
  }

  scan(req: ScanRequest): Promise<AgentResult<ScanResult>> {
    return this.backend.scan(req);
  }

  async print(req: PrintRequest): Promise<AgentResult<PrintResult>> {
    const res = await this.backend.print(req);
    // Gdy backend nie nada jobId (np. stub), zachowujemy spójny kształt danych.
    if (res.ok && res.data && !res.data.jobId) {
      return ok<PrintResult>({ jobId: randomUUID() });
    }
    return res;
  }

  ocr(req: OcrRequest): Promise<AgentResult<OcrResult>> {
    return this.backend.ocr(req);
  }
}
