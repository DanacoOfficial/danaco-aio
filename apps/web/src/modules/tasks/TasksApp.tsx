// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * TasksApp — główny widok modułu Zadania. Pasek narzędzi: wybór listy zadań,
 * przełącznik trybu (tablica / lista), dodawanie zadania. Dwa widoki:
 * - tablica statusów (todo/doing/done) z przenoszeniem między kolumnami,
 * - lista z filtrem statusu i sortowaniem (priorytet → termin).
 *
 * Stan trzymany lokalnie; dane przez React Query (AbortController). Mutacje:
 * dodaj/edytuj/usuń, oznacz done (toggle status). Wszystko scopowane po
 * tenancie+użytkowniku na serwerze. Spina komponenty modułu — tylko pliki w
 * apps/web/src/modules/tasks/.
 */
import { useEffect, useMemo, useState } from 'react'
import './tasks.css'
import { errorMessage } from '../../lib/api'
import {
  useCreateTask,
  useDeleteTask,
  useTaskLists,
  useTasks,
  useUpdateTask,
} from './hooks'
import { TaskBoard } from './TaskBoard'
import { TaskListView } from './TaskListView'
import { TaskModal } from './TaskModal'
import type {
  TaskCreateData,
  TaskDto,
  TaskStatus,
  TaskUpdateData,
  TasksViewMode,
} from './types'

type ModalState = { mode: 'new'; status?: TaskStatus } | { mode: 'edit'; task: TaskDto } | null

export function TasksApp() {
  const [activeListId, setActiveListId] = useState<string | null>(null)
  const [view, setView] = useState<TasksViewMode>('board')
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all')
  const [modal, setModal] = useState<ModalState>(null)
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const listsQ = useTaskLists()
  const lists = listsQ.data ?? []

  // Wybierz pierwszą listę, gdy jeszcze nie wybrano (lub wybrana zniknęła).
  useEffect(() => {
    if (lists.length === 0) return
    if (!activeListId || !lists.some((l) => l.id === activeListId)) {
      setActiveListId(lists[0].id)
    }
  }, [lists, activeListId])

  const tasksQ = useTasks({ list: activeListId ?? undefined }, !!activeListId)
  const tasks = tasksQ.data ?? []

  const createTask = useCreateTask()
  const updateTask = useUpdateTask()
  const deleteTask = useDeleteTask()

  // Auto-ukrycie toasta.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const counts = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done').length
    return { total: tasks.length, open }
  }, [tasks])

  function handleCreate(data: TaskCreateData) {
    if (!activeListId) return
    createTask.mutate(
      { ...data, list: activeListId },
      {
        onSuccess: () => {
          setModal(null)
          setToast('Dodano zadanie.')
        },
        onError: (e) => setToast(errorMessage(e)),
      },
    )
  }

  function handleUpdate(taskId: string, data: TaskUpdateData) {
    updateTask.mutate(
      { taskId, data },
      {
        onSuccess: () => {
          setModal(null)
          setToast('Zapisano zmiany.')
        },
        onError: (e) => setToast(errorMessage(e)),
      },
    )
  }

  function handleToggleDone(task: TaskDto) {
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done'
    setBusyTaskId(task.id)
    updateTask.mutate(
      { taskId: task.id, data: { status: nextStatus } },
      {
        onError: (e) => setToast(errorMessage(e)),
        onSettled: () => setBusyTaskId(null),
      },
    )
  }

  function handleMove(task: TaskDto, status: TaskStatus) {
    if (task.status === status) return
    setBusyTaskId(task.id)
    updateTask.mutate(
      { taskId: task.id, data: { status } },
      {
        onError: (e) => setToast(errorMessage(e)),
        onSettled: () => setBusyTaskId(null),
      },
    )
  }

  function handleDelete(task: TaskDto) {
    if (!window.confirm(`Usunąć zadanie „${task.title}”?`)) return
    setBusyTaskId(task.id)
    deleteTask.mutate(task.id, {
      onSuccess: () => setToast('Usunięto zadanie.'),
      onError: (e) => setToast(errorMessage(e)),
      onSettled: () => setBusyTaskId(null),
    })
  }

  const saving = createTask.isPending || updateTask.isPending

  return (
    <div className="task-root">
      <header className="task-toolbar">
        <h1 className="task-toolbar__title">Zadania</h1>

        <label className="task-toolbar__list">
          <span className="task-visually-hidden">Lista zadań</span>
          <select
            className="task-input task-input--compact"
            value={activeListId ?? ''}
            onChange={(e) => setActiveListId(e.target.value || null)}
            disabled={listsQ.isLoading || lists.length === 0}
            aria-label="Wybierz listę zadań"
          >
            {lists.length === 0 ? (
              <option value="">{listsQ.isLoading ? 'Ładowanie…' : 'Brak list'}</option>
            ) : (
              lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))
            )}
          </select>
        </label>

        <span className="task-toolbar__count" aria-live="polite">
          {counts.open} otwartych / {counts.total}
        </span>

        <div className="task-toolbar__spacer" />

        <div className="task-segment" role="group" aria-label="Tryb widoku">
          <button
            type="button"
            className={`task-segment__btn${view === 'board' ? ' task-segment__btn--active' : ''}`}
            aria-pressed={view === 'board'}
            onClick={() => setView('board')}
          >
            Tablica
          </button>
          <button
            type="button"
            className={`task-segment__btn${view === 'list' ? ' task-segment__btn--active' : ''}`}
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            Lista
          </button>
        </div>

        <button
          type="button"
          className="task-btn task-btn--primary"
          onClick={() => setModal({ mode: 'new' })}
          disabled={!activeListId}
        >
          + Nowe zadanie
        </button>
      </header>

      <div className="task-body">
        {tasksQ.isError ? (
          <div className="task-state task-state--error" role="alert">
            <p>{errorMessage(tasksQ.error)}</p>
            <button type="button" className="task-btn task-btn--ghost" onClick={() => tasksQ.refetch()}>
              Spróbuj ponownie
            </button>
          </div>
        ) : tasksQ.isLoading && tasks.length === 0 ? (
          <div className="task-state" role="status" aria-busy="true" aria-label="Ładowanie zadań">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="skeleton"
                style={{ height: 40, marginBottom: 'var(--space-2)', borderRadius: 'var(--radius-md)' }}
              />
            ))}
          </div>
        ) : view === 'board' ? (
          <TaskBoard
            tasks={tasks}
            busyTaskId={busyTaskId}
            onAdd={(status) => setModal({ mode: 'new', status })}
            onEdit={(task) => setModal({ mode: 'edit', task })}
            onToggleDone={handleToggleDone}
            onDelete={handleDelete}
            onMove={handleMove}
          />
        ) : (
          <TaskListView
            tasks={tasks}
            statusFilter={statusFilter}
            busyTaskId={busyTaskId}
            onStatusFilter={setStatusFilter}
            onEdit={(task) => setModal({ mode: 'edit', task })}
            onToggleDone={handleToggleDone}
            onDelete={handleDelete}
          />
        )}
      </div>

      {modal ? (
        <TaskModal
          task={modal.mode === 'edit' ? modal.task : null}
          defaultStatus={modal.mode === 'new' ? modal.status : undefined}
          saving={saving}
          onClose={() => setModal(null)}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
        />
      ) : null}

      {toast ? (
        <div className="task-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </div>
  )
}
