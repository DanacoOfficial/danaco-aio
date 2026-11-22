// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/** Wspólne kształty odpowiedzi API i błędów (front i back trzymają się tego kontraktu). */

export interface ApiError {
  error: string
  detail?: unknown
  requestId?: string
}

export interface Paginated<T> {
  total: number
  offset: number
  limit: number
  items: T[]
}

export interface HealthStatus {
  ok: boolean
  service: string
  version: string
  ts: string
  checks?: Record<string, 'ok' | 'fail'>
}

export interface LoginResult {
  user: { id: string; tenantId: string; email: string; displayName: string; role: string }
}
