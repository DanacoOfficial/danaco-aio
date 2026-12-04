// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Typy modułu Zadania (front). Lustro publicznych kształtów z backendu
 * (apps/api/src/modules/tasks) — daty jako ISO (lub null), statusy/priorytety
 * jako stałe literały. Trzymane lokalnie w module (bez zależności od
 * @danaco-aio/contracts).
 */

/** Statusy zadania — kolumny tablicy (todo/doing/done). */
export type TaskStatus = 'todo' | 'doing' | 'done'

/** Priorytety zadania. */
export type TaskPriority = 'low' | 'normal' | 'high'

/** Publiczny kształt listy zadań zwracany przez API (/api/tasks/lists). */
export interface TaskListDto {
  id: string
  name: string
  color: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

/** Publiczny kształt zadania zwracany przez API (/api/tasks/tasks). */
export interface TaskDto {
  id: string
  listId: string
  title: string
  notes: string | null
  status: TaskStatus
  priority: TaskPriority
  dueAt: string | null
  doneAt: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

/** Dane formularza tworzenia zadania (wysyłane do API). */
export interface TaskCreateData {
  list?: string
  title: string
  notes?: string
  status?: TaskStatus
  priority?: TaskPriority
  /** ISO 8601 lub null (brak terminu). */
  dueAt?: string | null
  sortOrder?: number
}

/** Dane częściowej aktualizacji zadania (PUT). */
export interface TaskUpdateData {
  list?: string
  title?: string
  notes?: string | null
  status?: TaskStatus
  priority?: TaskPriority
  dueAt?: string | null
  sortOrder?: number
}

/** Filtry listy zadań. */
export interface TaskQueryParams {
  list?: string
  status?: TaskStatus
}

/** Odpowiedzi API (koperty). */
export interface ListTaskListsResponse {
  lists: TaskListDto[]
}
export interface ListTasksResponse {
  tasks: TaskDto[]
}
export interface TaskResponse {
  task: TaskDto
}
export interface TaskListResponse {
  list: TaskListDto
}

/** Tryb widoku zadań. */
export type TasksViewMode = 'board' | 'list'
