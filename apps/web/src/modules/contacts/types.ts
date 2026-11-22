// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy modułu Kontakty / CRM (front). Lustro publicznych kształtów z backendu
 * (apps/api/src/modules/contacts) — daty jako ISO, tablice znormalizowane.
 * Trzymane lokalnie w module (bez zależności od @danaco-aio/contracts).
 */

/** Publiczny kształt kontaktu zwracany przez API (/api/contacts). */
export interface ContactDto {
  id: string
  ownerId: string | null
  displayName: string
  firstName: string | null
  lastName: string | null
  org: string | null
  title: string | null
  emails: string[]
  phones: string[]
  tags: string[]
  notes: string | null
  createdAt: string
  updatedAt: string
}

/** Dane formularza tworzenia/edycji kontaktu (wysyłane do API). */
export interface ContactFormData {
  displayName: string
  firstName?: string
  lastName?: string
  org?: string
  title?: string
  emails?: string[]
  phones?: string[]
  tags?: string[]
  notes?: string
}

/** Odpowiedź listy kontaktów (paginacja po offset/limit). */
export interface ListContactsResponse {
  contacts: ContactDto[]
  total: number
  limit: number
  offset: number
}

/** Pojedynczy kontakt w kopercie (GET/POST/PUT zwracają { contact }). */
export interface ContactResponse {
  contact: ContactDto
}

/** Wynik importu vCard. */
export interface ImportVcardResult {
  imported: number
  skipped: number
  contacts: ContactDto[]
}

/** Filtry listy/eksportu. */
export interface ContactListParams {
  q?: string
  tag?: string
  limit?: number
  offset?: number
}
