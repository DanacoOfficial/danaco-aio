// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Danaco AiO — agent lokalny: serwer lokalny (most do sprzętu i telefonu).
 *
 * Nasłuchuje WYŁĄCZNIE na 127.0.0.1 (pętla zwrotna) — nigdy na interfejsie
 * publicznym. Pełni dwie role:
 *   1) endpoint dla telefonu w procesie parowania (POST /pair/confirm),
 *   2) lekki endpoint zdrowia/diagnostyki (GET /health) dla narzędzi lokalnych.
 *
 * Powłoka desktop NIE rozmawia z agentem przez ten serwer — rozmawia w procesie
 * (in-process), bo agent działa w main. Serwer istnieje dla telefonu i jako
 * miejsce na docelowy kanał WebSocket + mutual-TLS (patrz README).
 *
 * Implementacja używa wyłącznie wbudowanego `node:http` — bez nowych zależności.
 */

import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { StubPhoneBridge } from './phone-bridge.js';

const LOOPBACK = '127.0.0.1';

/** Czyta body żądania z limitem rozmiaru (ochrona przed nadużyciem). */
function readBody(req: IncomingMessage, limitBytes = 64 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > limitBytes) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(body);
}

/** Serwer lokalny agenta. */
export class LocalAgentServer {
  private server: Server | null = null;
  private boundPort = 0;
  private readonly phone: StubPhoneBridge;

  constructor(phone: StubPhoneBridge) {
    this.phone = phone;
  }

  /** Adres host:port, gdy serwer działa (do osadzenia w kodzie QR parowania). */
  get endpoint(): string {
    return this.boundPort ? `${LOOPBACK}:${this.boundPort}` : '';
  }

  /** Uruchamia serwer na losowym wolnym porcie pętli zwrotnej. */
  start(preferredPort = 0): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = createServer((req, res) => this.handle(req, res));
      server.on('error', reject);
      // Nasłuch tylko na loopbacku — krytyczne dla bezpieczeństwa.
      server.listen(preferredPort, LOOPBACK, () => {
        const addr = server.address() as AddressInfo | null;
        this.boundPort = addr?.port ?? 0;
        this.server = server;
        resolve(this.boundPort);
      });
    });
  }

  /** Zatrzymuje serwer (przy zamykaniu aplikacji). */
  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close(() => {
        this.server = null;
        this.boundPort = 0;
        resolve();
      });
    });
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // Twarde odrzucenie żądań spoza loopbacku (obrona w głąb).
    const remote = req.socket.remoteAddress ?? '';
    if (remote !== LOOPBACK && remote !== '::1' && remote !== '::ffff:127.0.0.1') {
      sendJson(res, 403, { ok: false, code: 'forbidden' });
      return;
    }

    const url = req.url ?? '/';

    if (req.method === 'GET' && url === '/health') {
      sendJson(res, 200, { ok: true, code: 'ok', data: { service: 'danaco-local-agent' } });
      return;
    }

    // Telefon potwierdza parowanie tokenem z kodu QR.
    if (req.method === 'POST' && url === '/pair/confirm') {
      try {
        const raw = await readBody(req);
        const parsed = JSON.parse(raw) as { token?: unknown; deviceName?: unknown };
        const token = typeof parsed.token === 'string' ? parsed.token : '';
        const deviceName = typeof parsed.deviceName === 'string' ? parsed.deviceName : 'Telefon';
        if (!token) {
          sendJson(res, 400, { ok: false, code: 'invalid_request' });
          return;
        }
        const confirmed = this.phone.confirmPairing(token, deviceName);
        sendJson(res, confirmed ? 200 : 409, {
          ok: confirmed,
          code: confirmed ? 'ok' : 'not_paired',
        });
      } catch {
        sendJson(res, 400, { ok: false, code: 'invalid_request' });
      }
      return;
    }

    sendJson(res, 404, { ok: false, code: 'not_found' });
  }
}
