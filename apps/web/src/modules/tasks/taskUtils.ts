// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Pomocnicze funkcje prezentacyjne modułu Zadania: etykiety statusów/priorytetów,
 * formatowanie terminów (dueAt) i klasyfikacja terminowości. Teksty po polsku.
 */
import type { TaskPriority, TaskStatus } from './types'

export const STATUS_ORDER: TaskStatus[] = ['todo', 'doing', 'done']

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'Do zrobienia',
  doing: 'W toku',
  done: 'Zrobione',
}

export const PRIORITY_ORDER: TaskPriority[] = ['high', 'normal', 'low']

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Niski',
  normal: 'Normalny',
  high: 'Wysoki',
}

/** Waga priorytetu do sortowania (wysoki na górze). */
export function priorityWeight(p: TaskPriority): number {
  return p === 'high' ? 0 : p === 'normal' ? 1 : 2
}

/** Klasyfikacja terminu względem dnia dzisiejszego. */
export type DueState = 'none' | 'overdue' | 'today' | 'soon' | 'later'

const dateFmt = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'short',
})
const dateTimeFmt = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Zwraca stan terminu dla zadania (uwzględnia, czy zadanie jest zrobione). */
export function dueState(dueAt: string | null, status: TaskStatus): DueState {
  if (!dueAt) return 'none'
  const due = new Date(dueAt)
  if (Number.isNaN(due.getTime())) return 'none'
  if (status === 'done') return 'later'
  const today = startOfDay(new Date())
  const dueDay = startOfDay(due)
  const diffDays = Math.round((dueDay - today) / 86_400_000)
  if (diffDays < 0) return 'overdue'
  if (diffDays === 0) return 'today'
  if (diffDays <= 3) return 'soon'
  return 'later'
}

/** Czytelna etykieta terminu (np. „Dziś”, „Zaległe”, data). */
export function formatDue(dueAt: string | null): string {
  if (!dueAt) return ''
  const due = new Date(dueAt)
  if (Number.isNaN(due.getTime())) return ''
  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0
  const today = startOfDay(new Date())
  const dueDay = startOfDay(due)
  const diffDays = Math.round((dueDay - today) / 86_400_000)
  if (diffDays === 0) return hasTime ? `Dziś, ${timeLabel(due)}` : 'Dziś'
  if (diffDays === 1) return hasTime ? `Jutro, ${timeLabel(due)}` : 'Jutro'
  if (diffDays === -1) return 'Wczoraj'
  return hasTime ? dateTimeFmt.format(due) : dateFmt.format(due)
}

function timeLabel(d: Date): string {
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(d)
}

/**
 * Konwersja Date -> wartość pola <input type="datetime-local"> (lokalny czas, bez sekund).
 */
export function toDatetimeLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}`
}

/** Konwersja wartości <input type="datetime-local"> -> ISO (lub null gdy puste). */
export function fromDatetimeLocal(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}
