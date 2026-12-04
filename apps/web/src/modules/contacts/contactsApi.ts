// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API kontaktów (/api/contacts/*). Używa cienkiego klienta
 * src/lib/api.ts (credentials include, typowane błędy ApiClientError).
 * Każde wywołanie przyjmuje opcjonalny AbortSignal (anulowanie zapytań w locie
 * przy zmianie wyszukiwania / odmontowaniu — analogicznie do modułów mail/calendar).
 *
 * Eksport vCard nie idzie przez api.get (zwraca text/vcard, nie JSON) — pobieramy
 * surowo przez fetch z credentials, by uzyskać treść pliku .vcf.
 */
import { api } from '../../lib/api'
import type {
  ContactFormData,
  ContactListParams,
  ContactResponse,
  ImportVcardResult,
  ListContactsResponse,
} from './types'

function listQuery(params: ContactListParams): string {
  const q = new URLSearchParams()
  if (params.q) q.set('q', params.q)
  if (params.tag) q.set('tag', params.tag)
  if (params.limit != null) q.set('limit', String(params.limit))
  if (params.offset != null) q.set('offset', String(params.offset))
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const contactsApi = {
  // ---------- CRUD ----------
  list: (params: ContactListParams, signal?: AbortSignal) =>
    api.get<ListContactsResponse>(`/contacts${listQuery(params)}`, signal),

  get: (contactId: string, signal?: AbortSignal) =>
    api.get<ContactResponse>(`/contacts/${encodeURIComponent(contactId)}`, signal),

  create: (data: ContactFormData, signal?: AbortSignal) =>
    api.post<ContactResponse>('/contacts', data, signal),

  update: (contactId: string, data: Partial<ContactFormData>, signal?: AbortSignal) =>
    api.put<ContactResponse>(`/contacts/${encodeURIComponent(contactId)}`, data, signal),

  remove: (contactId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/contacts/${encodeURIComponent(contactId)}`, signal),

  // ---------- import / eksport vCard ----------
  importVcard: (vcard: string, signal?: AbortSignal) =>
    api.post<ImportVcardResult>('/contacts/import', { vcard }, signal),

  /**
   * Eksport vCard — zwraca surową treść .vcf (text/vcard). Klient JSON nie pasuje,
   * więc używamy fetch bezpośrednio (credentials include jak w lib/api).
   */
  exportVcard: async (params: { q?: string; tag?: string }, signal?: AbortSignal): Promise<string> => {
    const q = new URLSearchParams()
    if (params.q) q.set('q', params.q)
    if (params.tag) q.set('tag', params.tag)
    const s = q.toString()
    const res = await fetch(`/api/contacts/export${s ? `?${s}` : ''}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'text/vcard' },
      signal,
    })
    if (!res.ok) {
      throw new Error('export_failed')
    }
    return res.text()
  },
}
