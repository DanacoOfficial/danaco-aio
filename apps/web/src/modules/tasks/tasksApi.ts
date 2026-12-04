// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API zadań (/api/tasks/*). Używa cienkiego klienta
 * src/lib/api.ts (credentials include, typowane błędy ApiClientError).
 * Każde wywołanie przyjmuje opcjonalny AbortSignal (anulowanie zapytań w locie
 * przy zmianie filtra / odmontowaniu — analogicznie do modułów contacts/calendar).
 *
 * Trasy backendu: listy pod /api/tasks/lists, zadania pod /api/tasks/tasks.
 */
import { api } from '../../lib/api'
import type {
  ListTaskListsResponse,
  ListTasksResponse,
  TaskCreateData,
  TaskListResponse,
  TaskQueryParams,
  TaskResponse,
  TaskUpdateData,
} from './types'

function taskQuery(params: TaskQueryParams): string {
  const q = new URLSearchParams()
  if (params.list) q.set('list', params.list)
  if (params.status) q.set('status', params.status)
  const s = q.toString()
  return s ? `?${s}` : ''
}

export const tasksApi = {
  // ---------- listy zadań ----------
  listLists: (signal?: AbortSignal) => api.get<ListTaskListsResponse>('/tasks/lists', signal),

  createList: (data: { name: string; color?: string; sortOrder?: number }, signal?: AbortSignal) =>
    api.post<TaskListResponse>('/tasks/lists', data, signal),

  updateList: (
    listId: string,
    data: { name?: string; color?: string; sortOrder?: number },
    signal?: AbortSignal,
  ) => api.put<TaskListResponse>(`/tasks/lists/${encodeURIComponent(listId)}`, data, signal),

  deleteList: (listId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/tasks/lists/${encodeURIComponent(listId)}`, signal),

  // ---------- zadania ----------
  listTasks: (params: TaskQueryParams, signal?: AbortSignal) =>
    api.get<ListTasksResponse>(`/tasks/tasks${taskQuery(params)}`, signal),

  createTask: (data: TaskCreateData, signal?: AbortSignal) =>
    api.post<TaskResponse>('/tasks/tasks', data, signal),

  updateTask: (taskId: string, data: TaskUpdateData, signal?: AbortSignal) =>
    api.put<TaskResponse>(`/tasks/tasks/${encodeURIComponent(taskId)}`, data, signal),

  deleteTask: (taskId: string, signal?: AbortSignal) =>
    api.del<{ ok: true }>(`/tasks/tasks/${encodeURIComponent(taskId)}`, signal),
}
