// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu kalendarza.
 * - klucze zapytań (calKeys) spójne i scopowane per zakres/kalendarz,
 * - wszystkie queryFn przekazują { signal } do calendarApi (AbortController),
 * - mutacje unieważniają listę wydarzeń (i kalendarze, gdy trzeba).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { calendarApi } from './calendarApi'
import type { EventFormData } from './types'

export const calKeys = {
  all: ['calendar'] as const,
  calendars: () => ['calendar', 'calendars'] as const,
  events: (from: string, to: string, calendarId: string | null) =>
    ['calendar', 'events', from, to, calendarId ?? 'all'] as const,
}

export function useCalendars() {
  return useQuery({
    queryKey: calKeys.calendars(),
    queryFn: ({ signal }) => calendarApi.listCalendars(signal).then((r) => r.calendars),
    staleTime: 60_000,
  })
}

/**
 * Wydarzenia w zakresie [from, to] (ISO). Zakres zmienia się przy nawigacji
 * widoku; React Query anuluje poprzednie zapytanie przez AbortSignal.
 */
export function useEvents(from: string, to: string, calendarId: string | null) {
  return useQuery({
    queryKey: calKeys.events(from, to, calendarId),
    queryFn: ({ signal }) =>
      calendarApi
        .listEvents({ from, to, calendarId: calendarId ?? undefined }, signal)
        .then((r) => r.events),
    staleTime: 10_000,
    placeholderData: (prev) => prev,
  })
}

/** Unieważnia wszystkie zapytania o listę wydarzeń (dowolny zakres). */
function useInvalidateEvents() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['calendar', 'events'] })
}

export function useCreateEvent() {
  const invalidate = useInvalidateEvents()
  return useMutation({
    mutationFn: (data: EventFormData) => calendarApi.createEvent(data),
    onSuccess: invalidate,
  })
}

export function useUpdateEvent() {
  const invalidate = useInvalidateEvents()
  return useMutation({
    mutationFn: (vars: { eventId: string; data: Partial<EventFormData> }) =>
      calendarApi.updateEvent(vars.eventId, vars.data),
    onSuccess: invalidate,
  })
}

export function useDeleteEvent() {
  const invalidate = useInvalidateEvents()
  return useMutation({
    mutationFn: (eventId: string) => calendarApi.deleteEvent(eventId),
    onSuccess: invalidate,
  })
}

export function useCreateCalendar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; color?: string; isDefault?: boolean }) =>
      calendarApi.createCalendar(data),
    onSuccess: () => void qc.invalidateQueries({ queryKey: calKeys.calendars() }),
  })
}

export function useUpdateCalendar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (vars: {
      calendarId: string
      data: { name?: string; color?: string; isDefault?: boolean }
    }) => calendarApi.updateCalendar(vars.calendarId, vars.data),
    onSuccess: () => void qc.invalidateQueries({ queryKey: calKeys.calendars() }),
  })
}

export function useDeleteCalendar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (calendarId: string) => calendarApi.deleteCalendar(calendarId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: calKeys.calendars() })
      void qc.invalidateQueries({ queryKey: ['calendar', 'events'] })
    },
  })
}
