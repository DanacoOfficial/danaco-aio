// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * TaskListView — widok listy zadań z filtrem statusu i sortowaniem
 * (priorytet → termin). Pokazuje znacznik statusu na karcie. Filtr statusu
 * realizowany lokalnie (dane i tak scopowane po liście na serwerze).
 */
import { useMemo } from 'react'
import type { TaskDto, TaskStatus } from './types'
import { STATUS_LABEL, STATUS_ORDER, priorityWeight } from './taskUtils'
import { TaskCard } from './TaskCard'

interface Props {
  tasks: TaskDto[]
  statusFilter: TaskStatus | 'all'
  busyTaskId?: string | null
  onStatusFilter: (s: TaskStatus | 'all') => void
  onEdit: (task: TaskDto) => void
  onToggleDone: (task: TaskDto) => void
  onDelete: (task: TaskDto) => void
}

function sortTasks(a: TaskDto, b: TaskDto): number {
  // Niezrobione przed zrobionymi.
  const ad = a.status === 'done' ? 1 : 0
  const bd = b.status === 'done' ? 1 : 0
  if (ad !== bd) return ad - bd
  const pw = priorityWeight(a.priority) - priorityWeight(b.priority)
  if (pw !== 0) return pw
  const at = a.dueAt ? new Date(a.dueAt).getTime() : Number.POSITIVE_INFINITY
  const bt = b.dueAt ? new Date(b.dueAt).getTime() : Number.POSITIVE_INFINITY
  return at - bt
}

export function TaskListView({
  tasks,
  statusFilter,
  busyTaskId,
  onStatusFilter,
  onEdit,
  onToggleDone,
  onDelete,
}: Props) {
  const visible = useMemo(() => {
    const filtered =
      statusFilter === 'all' ? tasks : tasks.filter((t) => t.status === statusFilter)
    return [...filtered].sort(sortTasks)
  }, [tasks, statusFilter])

  return (
    <div className="task-listview">
      <div className="task-filterbar" role="group" aria-label="Filtruj wg statusu">
        <button
          type="button"
          className={`task-chip${statusFilter === 'all' ? ' task-chip--active' : ''}`}
          aria-pressed={statusFilter === 'all'}
          onClick={() => onStatusFilter('all')}
        >
          Wszystkie
        </button>
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            type="button"
            className={`task-chip${statusFilter === s ? ' task-chip--active' : ''}`}
            aria-pressed={statusFilter === s}
            onClick={() => onStatusFilter(s)}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="task-empty">Brak zadań spełniających kryteria.</p>
      ) : (
        <ul className="task-list">
          {visible.map((task) => (
            <li key={task.id} className="task-list__item">
              <TaskCard
                task={task}
                showStatus
                busy={busyTaskId === task.id}
                onEdit={onEdit}
                onToggleDone={onToggleDone}
                onDelete={onDelete}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
