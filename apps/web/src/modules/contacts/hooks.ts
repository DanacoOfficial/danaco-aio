// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu Kontakty / CRM.
 * - klucze zapytań (contactKeys) spójne i scopowane per filtr (q/tag),
 * - wszystkie queryFn przekazują { signal } do contactsApi (AbortController),
 * - mutacje unieważniają listę kontaktów (i pojedynczy kontakt, gdy trzeba).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { contactsApi } from './contactsApi'
import type { ContactFormData, ContactListParams } from './types'

export const contactKeys = {
  all: ['contacts'] as const,
  list: (q: string, tag: string) => ['contacts', 'list', q, tag] as const,
  detail: (contactId: string) => ['contacts', 'detail', contactId] as const,
}

/**
 * Lista kontaktów wg filtrów (q/tag). Zmiana filtra zmienia klucz — React Query
 * anuluje poprzednie zapytanie przez AbortSignal. Limit wysoki: lista lokalna
 * z filtrowaniem po stronie klienta dla zaznaczania tagów.
 */
export function useContacts(q: string, tag: string) {
  return useQuery({
    queryKey: contactKeys.list(q, tag),
    queryFn: ({ signal }) =>
      contactsApi
        .list({ q: q || undefined, tag: tag || undefined, limit: 500, offset: 0 }, signal)
        .then((r) => r),
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })
}

export function useContact(contactId: string | null) {
  return useQuery({
    queryKey: contactId ? contactKeys.detail(contactId) : ['contacts', 'detail', 'none'],
    queryFn: ({ signal }) =>
      contactsApi.get(contactId as string, signal).then((r) => r.contact),
    enabled: !!contactId,
    staleTime: 15_000,
  })
}

/** Unieważnia wszystkie listy kontaktów (dowolny filtr). */
function useInvalidateLists() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['contacts', 'list'] })
}

export function useCreateContact() {
  const invalidate = useInvalidateLists()
  return useMutation({
    mutationFn: (data: ContactFormData) => contactsApi.create(data).then((r) => r.contact),
    onSuccess: invalidate,
  })
}

export function useUpdateContact() {
  const qc = useQueryClient()
  const invalidate = useInvalidateLists()
  return useMutation({
    mutationFn: (vars: { contactId: string; data: Partial<ContactFormData> }) =>
      contactsApi.update(vars.contactId, vars.data).then((r) => r.contact),
    onSuccess: (contact) => {
      invalidate()
      qc.setQueryData(contactKeys.detail(contact.id), contact)
    },
  })
}

export function useDeleteContact() {
  const qc = useQueryClient()
  const invalidate = useInvalidateLists()
  return useMutation({
    mutationFn: (contactId: string) => contactsApi.remove(contactId),
    onSuccess: (_r, contactId) => {
      invalidate()
      qc.removeQueries({ queryKey: contactKeys.detail(contactId) })
    },
  })
}

export function useImportVcard() {
  const invalidate = useInvalidateLists()
  return useMutation({
    mutationFn: (vcard: string) => contactsApi.importVcard(vcard),
    onSuccess: invalidate,
  })
}

/** Filtry filtrowane są po stronie listy — params nie używane w hooku. */
export type { ContactListParams }
