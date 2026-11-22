// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/**
 * Schematy walidacji wejścia (zod) dla modułu Auth.
 * Walidujemy w serwisie/kontrolerze — globalny ValidationPipe zostawia surowe body nietknięte,
 * bo nie używamy DTO opartych o class-validator (zależność niedostępna w backendzie).
 */

// Hasło: 8–200 znaków (zgodnie z danaco-mail).
const passwordSchema = z.string().min(8, 'haslo zbyt krotkie').max(200)
// PIN: 4–12 cyfr.
const pinSchema = z.string().regex(/^\d{4,12}$/, 'PIN musi miec 4-12 cyfr')
const emailSchema = z.string().email().max(254)

export const registerSchema = z.object({
  orgName: z.string().min(1, 'nazwa organizacji wymagana').max(120),
  email: emailSchema,
  displayName: z.string().min(1).max(120).optional(),
  password: passwordSchema,
})
export type RegisterInput = z.infer<typeof registerSchema>

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
})
export type LoginInput = z.infer<typeof loginSchema>

export const pinSetSchema = z.object({ pin: pinSchema })
export type PinSetInput = z.infer<typeof pinSetSchema>

export const pinLoginSchema = z.object({
  email: emailSchema,
  pin: z.string().min(1).max(12),
})
export type PinLoginInput = z.infer<typeof pinLoginSchema>

/**
 * Slug tenanta z nazwy organizacji: lowercase, ASCII, myślniki, bez znaków diakrytycznych.
 * Gwarantuje niepusty wynik (fallback 'org').
 */
export function slugify(input: string): string {
  const base = input
    // litery ze "skreśleniem" (ł/Ł) nie rozkładają się przez NFKD — mapujemy ręcznie
    .replace(/Ł/g, 'L')
    .replace(/ł/g, 'l')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // usuń diakrytyki
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return base || 'org'
}
