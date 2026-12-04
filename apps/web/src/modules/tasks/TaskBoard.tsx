// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * TaskBoard — tablica statusów (kolumny: Do zrobienia / W toku / Zrobione).
 * Zadania rozkładane do kolumn wg statusu, w kolumnie sortowane po priorytecie,
 * a następnie po sortOrder/terminie. Przyciski przenoszenia między kolumnami
 * (dostępna alternatywa dla drag&drop). Każda kolumna ma „+” do dodania zadania.
 */
import { useMemo } from 'react'
import type { TaskDto, TaskStatus } from './types'
import { STATUS_LABEL, STATUS_ORDER, priorityWeight } from './taskUtils'
import { TaskCard } from './TaskCard'

interface Props {
  tasks: TaskDto[]
  busyTaskId?: string | null
  onAdd: (status: TaskStatus) => void
  onEdit: (task: TaskDto) => void
  onToggleDone: (task: TaskDto) => void
  onDelete: (task: TaskDto) => void
  onMove: (task: TaskDto, status: TaskStatus) => void
}

function sortTasks(a: TaskDto, b: TaskDto): number {
  const pw = priorityWeight(a.priority) - priorityWeight(b.priority)
  if (pw !== 0) return pw
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
  // Bez terminu na koniec, inaczej rosnąco po terminie.
  const ad = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY
  const bd = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY
  return ad - bd
}

export function TaskBoard({
  tasks,
  busyTaskId,
  onAdd,
  onEdit,
  onToggleDone,
  onDelete,
  onMove,
}: Props) {
  const byStatus = useMemo(() => {
    const map: Record<TaskStatus, TaskDto[]> = { todo: [], doing: [], done: [] }
    for (const t of tasks) map[t.status].push(t)
    for (const s of STATUS_ORDER) map[s].sort(sortTasks)
    return map
  }, [tasks])

  return (
    <div className="task-board" role="list" aria-label="Tablica zadań">
      {STATUS_ORDER.map((status) => {
        const col = byStatus[status]
        return (
          <section
            key={status}
            className={`task-col task-col--${status}`}
            role="listitem"
            aria-label={`${STATUS_LABEL[status]} (${col.length})`}
          >
            <header className="task-col__head">
              <h3 className="task-col__title">
                {STATUS_LABEL[status]} <span className="task-col__count">{col.length}</span>
              </h3>
              <button
                type="button"
                className="task-col__add"
                onClick={() => onAdd(status)}
                aria-label={`Dodaj zadanie do kolumny ${STATUS_LABEL[status]}`}
                title="Dodaj zadanie"
              >
                +
              </button>
            </header>

            <div className="task-col__body">
              {col.length === 0 ? (
                <p className="task-col__empty">Brak zadań</p>
              ) : (
                col.map((task) => {
                  const prev = prevStatus(status)
                  const next = nextStatus(status)
                  return (
                    <div key={task.id} className="task-col__item">
                      <TaskCard
                        task={task}
                        busy={busyTaskId === task.id}
                        onEdit={onEdit}
                        onToggleDone={onToggleDone}
                        onDelete={onDelete}
                      />
                      <div className="task-move" role="group" aria-label="Przenieś zadanie">
                        <button
                          type="button"
                          className="task-move__btn"
                          disabled={!prev || busyTaskId === task.id}
                          onClick={() => prev && onMove(task, prev)}
                          aria-label={prev ? `Przenieś do: ${STATUS_LABEL[prev]}` : 'Brak'}
                          title={prev ? STATUS_LABEL[prev] : ''}
                        >
                          &#x2190;
                        </button>
                        <button
                          type="button"
                          className="task-move__btn"
                          disabled={!next || busyTaskId === task.id}
                          onClick={() => next && onMove(task, next)}
                          aria-label={next ? `Przenieś do: ${STATUS_LABEL[next]}` : 'Brak'}
                          title={next ? STATUS_LABEL[next] : ''}
                        >
                          &#x2192;
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function prevStatus(s: TaskStatus): TaskStatus | null {
  const i = STATUS_ORDER.indexOf(s)
  return i > 0 ? STATUS_ORDER[i - 1] : null
}
function nextStatus(s: TaskStatus): TaskStatus | null {
  const i = STATUS_ORDER.indexOf(s)
  return i < STATUS_ORDER.length - 1 ? STATUS_ORDER[i + 1] : null
}
