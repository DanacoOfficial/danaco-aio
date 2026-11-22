// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Cienki klient HTTP powłoki front. Wszystkie wywołania idą do /api (proxy Vite
 * -> NestJS), z ciasteczkiem sesji (credentials: 'include'). Błędy są typowane:
 * zawsze rzucamy ApiClientError z bezpiecznym komunikatem dla UI.
 */
import type { ApiError } from '@danaco-aio/contracts'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly detail?: unknown
  constructor(status: number, code: string, message: string, detail?: unknown) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.detail = detail
  }
}

const BASE = '/api'

interface RequestOptions {
  method?: string
  body?: unknown
  signal?: AbortSignal
  headers?: Record<string, string>
}

/** Mapowanie statusu HTTP na czytelny, bezpieczny komunikat po polsku. */
function friendlyMessage(status: number, serverError?: string): string {
  switch (status) {
    case 0:
      return 'Brak połączenia z serwerem. Sprawdź sieć i spróbuj ponownie.'
    case 400:
      return 'Nieprawidłowe dane żądania.'
    case 401:
      return 'Sesja wygasła lub dane logowania są nieprawidłowe.'
    case 403:
      return 'Brak uprawnień do tej operacji.'
    case 404:
      return 'Nie znaleziono zasobu.'
    case 409:
      return 'Konflikt — zasób już istnieje lub jest zajęty.'
    case 429:
      return 'Zbyt wiele żądań. Spróbuj za chwilę.'
    default:
      if (status >= 500) return 'Błąd serwera. Spróbuj ponownie później.'
      return serverError && serverError.length < 120 ? serverError : 'Wystąpił nieoczekiwany błąd.'
  }
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = path.startsWith('/api') ? path : `${BASE}${path}`
  let res: Response
  try {
    res = await fetch(url, {
      method: opts.method ?? 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...opts.headers,
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e
    // Błąd sieci / brak serwera — nie wyciekamy surowego komunikatu.
    throw new ApiClientError(0, 'network_error', friendlyMessage(0))
  }

  if (res.status === 204) {
    return undefined as T
  }

  let payload: unknown = undefined
  const text = await res.text()
  if (text) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = undefined
    }
  }

  if (!res.ok) {
    const apiErr = payload as Partial<ApiError> | undefined
    const code = typeof apiErr?.error === 'string' ? apiErr.error : `http_${res.status}`
    throw new ApiClientError(
      res.status,
      code,
      friendlyMessage(res.status, typeof apiErr?.error === 'string' ? apiErr.error : undefined),
      apiErr?.detail,
    )
  }

  return payload as T
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: 'POST', body, signal }),
  put: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: 'PUT', body, signal }),
  patch: <T>(path: string, body?: unknown, signal?: AbortSignal) =>
    request<T>(path, { method: 'PATCH', body, signal }),
  del: <T>(path: string, signal?: AbortSignal) => request<T>(path, { method: 'DELETE', signal }),
}

/** Bezpieczne wyciągnięcie komunikatu z dowolnego błędu (dla UI). */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiClientError) return e.message
  if (e instanceof Error && e.name === 'AbortError') return 'Operacja anulowana.'
  return 'Wystąpił nieoczekiwany błąd.'
}
