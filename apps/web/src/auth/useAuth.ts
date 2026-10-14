/**
 * Hook uwierzytelnienia powłoki. Stan sesji pobieramy z /api/auth/me.
 * 401 traktujemy jako brak sesji (nie błąd). Uprawnienia z AuthContext
 * są używane przez powłokę do filtrowania widocznych modułów.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiClientError } from '../lib/api'
import type { Permission, Role } from '@danaco-aio/contracts'

export interface MeResponse {
  id: string
  tenantId: string
  email: string
  displayName: string
  role: Role
  permissions: Permission[]
  tenant?: { id: string; name: string; slug: string }
}

export const AUTH_ME_KEY = ['auth', 'me'] as const

export function useAuth() {
  const qc = useQueryClient()

  const query = useQuery<MeResponse | null>({
    queryKey: AUTH_ME_KEY,
    queryFn: async ({ signal }) => {
      try {
        return await api.get<MeResponse>('/auth/me', signal)
      } catch (e) {
        if (e instanceof ApiClientError && e.status === 401) {
          return null
        }
        throw e
      }
    },
    retry: false,
    staleTime: 30_000,
  })

  async function refresh() {
    await qc.invalidateQueries({ queryKey: AUTH_ME_KEY })
  }

  async function logout() {
    try {
      await api.post('/auth/logout')
    } catch {
      // logout best-effort — i tak czyścimy lokalny stan sesji
    }
    qc.setQueryData(AUTH_ME_KEY, null)
    await qc.invalidateQueries({ queryKey: AUTH_ME_KEY })
  }

  function hasPermission(perm: Permission | string): boolean {
    const u = query.data
    if (!u) return false
    return u.permissions.includes(perm as Permission)
  }

  return {
    user: query.data ?? null,
    isAuthenticated: !!query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refresh,
    logout,
    hasPermission,
  }
}
