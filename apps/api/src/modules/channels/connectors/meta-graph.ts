// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import crypto from 'node:crypto'

/**
 * Pomocniki Meta Graph API współdzielone przez konektory WhatsApp Cloud API i Messenger.
 *
 * SZCZERZE: cała wysyłka/weryfikacja działa wyłącznie po podaniu poświadczeń Meta
 * (token WABA/Page, App Secret). Bez nich konektory zwracają czytelny błąd
 * 'channel_not_configured' (sprawdzane w warstwie wyżej), a tu nie wykonujemy żądań.
 */

export const DEFAULT_GRAPH_VERSION = 'v21.0'

export function graphBaseUrl(version?: string): string {
  const v = version && /^v\d+\.\d+$/.test(version) ? version : DEFAULT_GRAPH_VERSION
  return `https://graph.facebook.com/${v}`
}

export interface GraphResult<T = unknown> {
  ok: boolean
  status: number
  data?: T
  errorCode?: string
  errorMessage?: string
}

/**
 * Wywołanie Graph API z tokenem Bearer. Zwraca ustrukturyzowany wynik (nie rzuca dla błędów HTTP)
 * — warstwa wyżej mapuje na ogólne kody błędów dla klienta (bez wycieku szczegółów Meta).
 */
export async function graphRequest<T = unknown>(
  url: string,
  token: string,
  init: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {},
): Promise<GraphResult<T>> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 10_000)
  try {
    const res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: ctrl.signal,
    })
    const text = await res.text()
    let parsed: unknown = undefined
    try {
      parsed = text ? JSON.parse(text) : undefined
    } catch {
      parsed = undefined
    }
    if (!res.ok) {
      const err = (parsed as { error?: { message?: string; code?: number } } | undefined)?.error
      return {
        ok: false,
        status: res.status,
        errorCode: err?.code != null ? String(err.code) : `http_${res.status}`,
        errorMessage: err?.message,
      }
    }
    return { ok: true, status: res.status, data: parsed as T }
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError'
    return { ok: false, status: 0, errorCode: aborted ? 'timeout' : 'network_error' }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Weryfikacja podpisu webhooka Meta (nagłówek X-Hub-Signature-256).
 * Format nagłówka: 'sha256=<hex>'. HMAC-SHA256 liczony z App Secret nad SUROWYM ciałem żądania.
 *
 * WAŻNE (uczciwie): Meta podpisuje DOKŁADNIE bajty surowego body. Jeśli warstwa HTTP nie zachowała
 * surowego body (NestExpress domyślnie parsuje JSON), podpis trzeba liczyć z surowego bufora,
 * a nie z ponownie serializowanego JSON-a. Dlatego ta funkcja przyjmuje `rawBody: string`
 * — wywołujący MUSI dostarczyć surowe body (patrz controller: req.rawBody / fallback z ostrzeżeniem).
 *
 * @returns true gdy podpis poprawny; false w każdym innym przypadku (brak sekretu/podpisu/niezgodność).
 */
export function verifyMetaSignature(rawBody: string, signatureHeader: string | undefined, appSecret: string | undefined): boolean {
  if (!appSecret || !signatureHeader) return false
  const m = /^sha256=([0-9a-f]+)$/i.exec(signatureHeader.trim())
  if (!m) return false
  const provided = Buffer.from(m[1], 'hex')
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest()
  if (provided.length !== expected.length) return false
  try {
    return crypto.timingSafeEqual(provided, expected)
  } catch {
    return false
  }
}
