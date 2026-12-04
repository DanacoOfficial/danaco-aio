// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: most Bluetooth do telefonu (jak Phone Link).
 *
 * Model wzorowany na KDE Connect: agent paruje się z telefonem przez kanał
 * lokalny, telefon zgłasza możliwości (notyfikacje/SMS/pliki), a komendy
 * przechodzą zawsze przez agenta (nigdy bezpośrednio przez renderer).
 *
 * Parowanie: agent generuje token + endpoint, które hub koduje w kodzie QR.
 * Telefon skanuje QR i nawiązuje połączenie lokalne, po czym uznajemy go za
 * sparowany. Tu implementacja referencyjna trzyma stan parowania w pamięci i
 * zwraca `not_paired` dla komend przed parowaniem — struktura protokołu działa,
 * realny transport BT/lokalny do podpięcia.
 */

import { randomUUID } from 'node:crypto';
import { ok, fail } from './platform.js';
import type {
  AgentResult,
  PhoneBridge,
  PhoneCapability,
  PhoneFileRequest,
  PhonePairResult,
  PhoneSmsRequest,
  PhoneStatus,
} from './types.js';

/** Walidacja numeru E.164 (uproszczona: + i 8–15 cyfr). */
function isE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

/** Czas życia tokenu parowania (5 minut). */
const PAIRING_TTL_MS = 5 * 60 * 1000;

/**
 * Referencyjny most BT — interfejs protokołu z trwałym (w pamięci) stanem
 * parowania. Komendy sprzętowe są stubami `not_implemented_on_this_host`,
 * ale logika parowania/statusu/ważności tokenu jest realna.
 */
export class StubPhoneBridge implements PhoneBridge {
  readonly name = 'kdeconnect-like';

  /** Endpoint lokalnego kanału agenta (host:port) dla telefonu. */
  private readonly endpoint: string;

  private paired = false;
  private deviceName: string | undefined;
  private pendingToken: { token: string; expiresAt: number } | null = null;
  private readonly defaultCapabilities: PhoneCapability[] = ['notifications', 'sms', 'files', 'battery'];

  constructor(endpoint: string) {
    this.endpoint = endpoint;
  }

  /** Wywoływane przez serwer lokalny, gdy telefon potwierdzi token parowania. */
  confirmPairing(token: string, deviceName: string): boolean {
    if (!this.pendingToken) return false;
    if (this.pendingToken.token !== token) return false;
    if (Date.now() > this.pendingToken.expiresAt) {
      this.pendingToken = null;
      return false;
    }
    this.paired = true;
    this.deviceName = deviceName;
    this.pendingToken = null;
    return true;
  }

  async status(): Promise<AgentResult<PhoneStatus>> {
    return ok<PhoneStatus>({
      paired: this.paired,
      // „connected” wymaga realnego transportu — przed nim trzymamy false.
      connected: false,
      deviceName: this.deviceName,
      capabilities: this.paired ? this.defaultCapabilities : undefined,
    });
  }

  async pair(): Promise<AgentResult<PhonePairResult>> {
    const token = randomUUID();
    const expiresAt = Date.now() + PAIRING_TTL_MS;
    this.pendingToken = { token, expiresAt };
    return ok<PhonePairResult>(
      { pairingToken: token, endpoint: this.endpoint, expiresAt },
      'Zeskanuj kod QR w aplikacji telefonu, aby dokończyć parowanie.',
    );
  }

  async sendSms(req: PhoneSmsRequest): Promise<AgentResult<{ messageId: string }>> {
    if (!isE164(req.to)) return fail('invalid_request', 'Numer odbiorcy musi być w formacie E.164 (np. +48…).');
    if (!req.body?.trim()) return fail('invalid_request', 'Treść SMS nie może być pusta.');
    if (!this.paired) return fail('not_paired', 'Telefon nie jest sparowany — wykonaj parowanie.');
    // Realny most BT do podpięcia: tu zwracamy brak obsługi na tym hoście.
    return fail('not_implemented_on_this_host', 'Wysyłka SMS przez most BT nie jest jeszcze dostępna na tym hoście.');
  }

  async sendFile(req: PhoneFileRequest): Promise<AgentResult<{ transferId: string }>> {
    if (!req.documentRef) return fail('invalid_request', 'Brak pliku do wysłania.');
    if (!this.paired) return fail('not_paired', 'Telefon nie jest sparowany — wykonaj parowanie.');
    return fail('not_implemented_on_this_host', 'Wysyłka pliku przez most BT nie jest jeszcze dostępna na tym hoście.');
  }
}
