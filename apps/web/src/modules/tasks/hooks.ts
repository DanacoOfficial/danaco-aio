// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu Zadania.
 * - klucze zapytań (taskKeys) spójne i scopowane per filtr (list/status),
 * - wszystkie queryFn przekazują { signal } do tasksApi (AbortController),
 * - mutacje unieważniają listy zadań (i listy/listy-zadań tam, gdzie trzeba).
 *
 * Backend scopuje wszystko po tenantId+userId — front nie przesyła tożsamości.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { tasksApi } from './tasksApi'
import type { TaskCreateData, TaskQueryParams, TaskUpdateData } from './types'

export const taskKeys = {
  all: ['tasks'] as const,
  lists: ['tasks', 'lists'] as const,
  taskList: (listId: string, status: string) => ['tasks', 'items', listId, status] as const,
}

/** Listy zadań użytkownika (backend tworzy domyślną przy pierwszym użyciu). */
export function useTaskLists() {
  return useQuery({
    queryKey: taskKeys.lists,
    queryFn: ({ signal }) => tasksApi.listLists(signal).then((r) => r.lists),
    staleTime: 30_000,
  })
}

/**
 * Zadania wg filtrów (lista + opcjonalny status). Zmiana filtra zmienia klucz —
 * React Query anuluje poprzednie zapytanie przez AbortSignal.
 */
export function useTasks(params: TaskQueryParams, enabled = true) {
  const listKey = params.list ?? ''
  const statusKey = params.status ?? ''
  return useQuery({
    queryKey: taskKeys.taskList(listKey, statusKey),
    queryFn: ({ signal }) => tasksApi.listTasks(params, signal).then((r) => r.tasks),
    enabled,
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  })
}

/** Unieważnia wszystkie zbiory zadań (dowolny filtr). */
function useInvalidateTasks() {
  const qc = useQueryClient()
  return () => void qc.invalidateQueries({ queryKey: ['tasks', 'items'] })
}

export function useCreateTask() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (data: TaskCreateData) => tasksApi.createTask(data).then((r) => r.task),
    onSuccess: invalidate,
  })
}

export function useUpdateTask() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (vars: { taskId: string; data: TaskUpdateData }) =>
      tasksApi.updateTask(vars.taskId, vars.data).then((r) => r.task),
    onSuccess: invalidate,
  })
}

export function useDeleteTask() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (taskId: string) => tasksApi.deleteTask(taskId),
    onSuccess: invalidate,
  })
}

export function useCreateTaskList() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (data: { name: string; color?: string }) =>
      tasksApi.createList(data).then((r) => r.list),
    onSuccess: () => void qc.invalidateQueries({ queryKey: taskKeys.lists }),
  })
}

export function useDeleteTaskList() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (listId: string) => tasksApi.deleteList(listId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: taskKeys.lists })
      void qc.invalidateQueries({ queryKey: ['tasks', 'items'] })
    },
  })
}
