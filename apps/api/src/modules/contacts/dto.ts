// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/** Walidacja wejścia modułu Kontakty / CRM (zod). Wszystkie komunikaty UI po polsku. */

/** Tablica e-maili — każdy zwalidowany jako adres, deduplikacja po stronie serwisu. */
const emailsArray = z.array(z.string().email('Nieprawidłowy adres e-mail')).max(50).optional()

/** Telefony — wolny format (różne notacje międzynarodowe), tylko limit długości/liczby. */
const phonesArray = z.array(z.string().min(1).max(60)).max(50).optional()

/** Tagi/kategorie CRM. */
const tagsArray = z.array(z.string().min(1).max(60)).max(50).optional()

export const contactCreateSchema = z.object({
  displayName: z.string().min(1, 'Nazwa wyświetlana jest wymagana').max(300),
  firstName: z.string().max(150).optional(),
  lastName: z.string().max(150).optional(),
  org: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
  emails: emailsArray,
  phones: phonesArray,
  tags: tagsArray,
  notes: z.string().max(20000).optional(),
})
export type ContactCreateInput = z.infer<typeof contactCreateSchema>

/** Aktualizacja częściowa — displayName, gdy podany, nadal musi być niepusty. */
export const contactUpdateSchema = contactCreateSchema.partial()
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>

/** Lista z wyszukiwaniem i paginacją. ?q szuka po displayName/org/email. */
export const contactListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().positive().max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
})
export type ContactListQuery = z.infer<typeof contactListQuerySchema>

/** Import vCard — surowa treść pliku .vcf. */
export const contactImportSchema = z.object({
  vcard: z.string().min(1, 'Brak treści vCard').max(5_000_000),
})
export type ContactImportInput = z.infer<typeof contactImportSchema>

/** Eksport vCard — opcjonalne filtry (jak lista) bez paginacji domyślnie. */
export const contactExportQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(60).optional(),
})
export type ContactExportQuery = z.infer<typeof contactExportQuerySchema>
