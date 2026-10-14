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
