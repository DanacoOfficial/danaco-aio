// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/** Walidacja wejścia modułu zadań (zod). Wszystkie pola UI po polsku. */

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Kolor musi być w formacie #RRGGBB')

/** ISO 8601 → Date (akceptuje string lub Date), null dopuszczalny dla wyczyszczenia terminu. */
const isoDate = z.coerce.date()

export const taskStatusEnum = z.enum(['todo', 'doing', 'done'])
export type TaskStatus = z.infer<typeof taskStatusEnum>

export const taskPriorityEnum = z.enum(['low', 'normal', 'high'])
export type TaskPriority = z.infer<typeof taskPriorityEnum>

// ---------- listy zadań ----------

export const listCreateSchema = z.object({
  name: z.string().min(1).max(120),
  color: hexColor.optional(),
  sortOrder: z.number().int().optional(),
})
export type ListCreateInput = z.infer<typeof listCreateSchema>

export const listUpdateSchema = z
  .object({
    name: z.string().min(1).max(120),
    color: hexColor,
    sortOrder: z.number().int(),
  })
  .partial()
export type ListUpdateInput = z.infer<typeof listUpdateSchema>

// ---------- zadania ----------

export const taskQuerySchema = z.object({
  list: z.string().min(1).optional(),
  status: taskStatusEnum.optional(),
})
export type TaskQuery = z.infer<typeof taskQuerySchema>

export const taskCreateSchema = z.object({
  list: z.string().min(1).optional(),
  title: z.string().min(1).max(300),
  notes: z.string().max(10000).optional(),
  status: taskStatusEnum.optional(),
  priority: taskPriorityEnum.optional(),
  dueAt: isoDate.nullable().optional(),
  sortOrder: z.number().int().optional(),
})
export type TaskCreateInput = z.infer<typeof taskCreateSchema>

export const taskUpdateSchema = z
  .object({
    list: z.string().min(1),
    title: z.string().min(1).max(300),
    notes: z.string().max(10000).nullable(),
    status: taskStatusEnum,
    priority: taskPriorityEnum,
    dueAt: isoDate.nullable(),
    sortOrder: z.number().int(),
  })
  .partial()
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>
