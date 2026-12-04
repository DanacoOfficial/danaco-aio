// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/** Walidacja wejścia modułu kalendarza (zod). Wszystkie pola UI po polsku. */

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Kolor musi być w formacie #RRGGBB')

/** ISO 8601 → Date (akceptuje string lub Date). */
const isoDate = z.coerce.date()

// ---------- kalendarze ----------

export const calendarCreateSchema = z.object({
  name: z.string().min(1).max(120),
  color: hexColor.optional(),
  isDefault: z.boolean().optional(),
})
export type CalendarCreateInput = z.infer<typeof calendarCreateSchema>

export const calendarUpdateSchema = z
  .object({
    name: z.string().min(1).max(120),
    color: hexColor,
    isDefault: z.boolean(),
  })
  .partial()
export type CalendarUpdateInput = z.infer<typeof calendarUpdateSchema>

// ---------- wydarzenia ----------

export const eventRangeQuerySchema = z
  .object({
    from: isoDate,
    to: isoDate,
    calendarId: z.string().min(1).optional(),
  })
  .refine((q) => q.from.getTime() <= q.to.getTime(), {
    message: 'Zakres dat nieprawidłowy: from musi być <= to',
    path: ['from'],
  })
export type EventRangeQuery = z.infer<typeof eventRangeQuerySchema>

const eventBase = z.object({
  calendarId: z.string().min(1).optional(),
  title: z.string().min(1).max(300),
  description: z.string().max(10000).optional(),
  location: z.string().max(300).optional(),
  startAt: isoDate,
  endAt: isoDate,
  allDay: z.boolean().optional(),
  rrule: z.string().max(1000).optional(),
  color: hexColor.optional(),
})

export const eventCreateSchema = eventBase.refine((e) => e.startAt.getTime() <= e.endAt.getTime(), {
  message: 'startAt musi być <= endAt',
  path: ['startAt'],
})
export type EventCreateInput = z.infer<typeof eventCreateSchema>

/** Aktualizacja częściowa — jeśli podano oba pola dat, walidujemy startAt <= endAt. */
export const eventUpdateSchema = eventBase
  .partial()
  .refine(
    (e) => !(e.startAt && e.endAt) || e.startAt.getTime() <= e.endAt.getTime(),
    { message: 'startAt musi być <= endAt', path: ['startAt'] },
  )
export type EventUpdateInput = z.infer<typeof eventUpdateSchema>
