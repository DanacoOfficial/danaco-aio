// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Powiadomienia powłoki Danaco AiO — typy + hak danych.
 *
 * Łączy źródło prawdy REST (/api/notifications) z napływem na żywo przez SSE
 * (lib/realtime.ts, zdarzenie "notification"). Hak `useNotifications`:
 *   - pobiera listę przez React Query (z AbortController),
 *   - nasłuchuje nowych powiadomień przez SSE i wstawia je na szczyt cache,
 *   - udostępnia akcje: oznacz jako przeczytane (jedno / wszystkie),
 *   - wystawia `unreadCount` do wskaźnika w powłoce.
 *
 * Kształt powiadomienia jest zgodny z NotificationsService.toPublic na backendzie.
 */
import { useCallback, useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import { realtime } from './realtime'

/** Publiczny kształt powiadomienia (zgodny z backendem). */
export interface AppNotification {
  id: string
  type: string
  title: string
  body: string | null
  data: unknown
  read: boolean
  /** ISO-8601. */
  createdAt: string
}

export interface NotificationsResponse {
  notifications: AppNotification[]
  unreadCount: number
}

const notificationsKey = (unread: boolean) => ['notifications', unread ? 'unread' : 'all'] as const

const notificationsApi = {
  list: (unread: boolean, signal?: AbortSignal) =>
    api.get<NotificationsResponse>(
      `/notifications${unread ? '?unread=true' : ''}`,
      signal,
    ),
  markRead: (id: string, signal?: AbortSignal) =>
    api.post<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`, undefined, signal),
  markAllRead: (signal?: AbortSignal) =>
    api.post<{ ok: true; updated: number }>('/notifications/read-all', undefined, signal),
}

/**
 * Hak listy powiadomień + akcji + nasłuchu SSE.
 * @param unread gdy true — pobiera tylko nieprzeczytane (np. do panelu „nowe”).
 */
export function useNotifications(unread = false) {
  const qc = useQueryClient()
  const key = notificationsKey(unread)

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => notificationsApi.list(unread, signal),
    staleTime: 30_000,
  })

  // Nasłuch nowych powiadomień na żywo: wstaw na szczyt i podbij licznik.
  useEffect(() => {
    const off = realtime.on('notification', (data) => {
      const notif = data as AppNotification
      if (!notif || typeof notif.id !== 'string') return
      qc.setQueryData<NotificationsResponse>(key, (prev) => {
        const base: NotificationsResponse = prev ?? { notifications: [], unreadCount: 0 }
        if (base.notifications.some((n) => n.id === notif.id)) return base
        return {
          notifications: [notif, ...base.notifications],
          unreadCount: base.unreadCount + (notif.read ? 0 : 1),
        }
      })
    })
    return off
  }, [qc, key])

  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: (_r, id) => {
      qc.setQueryData<NotificationsResponse>(key, (prev) => {
        if (!prev) return prev
        let changed = false
        const notifications = prev.notifications.map((n) => {
          if (n.id === id && !n.read) {
            changed = true
            return { ...n, read: true }
          }
          return n
        })
        return {
          notifications,
          unreadCount: changed ? Math.max(0, prev.unreadCount - 1) : prev.unreadCount,
        }
      })
    },
  })

  const markAllRead = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      qc.setQueryData<NotificationsResponse>(key, (prev) =>
        prev
          ? { notifications: prev.notifications.map((n) => ({ ...n, read: true })), unreadCount: 0 }
          : prev,
      )
      void qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const refetch = useCallback(() => void query.refetch(), [query])

  return {
    notifications: query.data?.notifications ?? [],
    unreadCount: query.data?.unreadCount ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch,
    markRead: (id: string) => markRead.mutate(id),
    markAllRead: () => markAllRead.mutate(),
    isMarking: markRead.isPending || markAllRead.isPending,
  }
}
