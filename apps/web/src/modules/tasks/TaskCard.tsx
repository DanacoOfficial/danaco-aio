// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * TaskCard — pojedyncza karta zadania (tablica i lista). Pokazuje tytuł,
 * priorytet, termin i status. Akcje: oznacz/odznacz „zrobione”, edytuj, usuń.
 * Cała karta jest klikalna do edycji (przycisk), checkbox „done” osobno.
 * Dostępność: <button>/<input>, aria-label, kontrast tokenów marki.
 */
import type { TaskDto } from './types'
import { PRIORITY_LABEL, STATUS_LABEL, dueState, formatDue } from './taskUtils'

interface Props {
  task: TaskDto
  onEdit: (task: TaskDto) => void
  onToggleDone: (task: TaskDto) => void
  onDelete: (task: TaskDto) => void
  busy?: boolean
  /** Pokaż znacznik statusu (przydatne w widoku listy, zbędne w kolumnie tablicy). */
  showStatus?: boolean
}

export function TaskCard({ task, onEdit, onToggleDone, onDelete, busy, showStatus }: Props) {
  const isDone = task.status === 'done'
  const due = dueState(task.dueAt, task.status)
  const dueLabel = formatDue(task.dueAt)

  return (
    <article className={`task-card${isDone ? ' task-card--done' : ''}`}>
      <div className="task-card__main">
        <input
          type="checkbox"
          className="task-card__check"
          checked={isDone}
          disabled={busy}
          onChange={() => onToggleDone(task)}
          aria-label={isDone ? `Oznacz „${task.title}” jako niezrobione` : `Oznacz „${task.title}” jako zrobione`}
        />
        <button
          type="button"
          className="task-card__title-btn"
          onClick={() => onEdit(task)}
          aria-label={`Edytuj zadanie: ${task.title}`}
        >
          <span className="task-card__title">{task.title}</span>
          {task.notes ? <span className="task-card__notes">{task.notes}</span> : null}
        </button>
      </div>

      <div className="task-card__meta">
        <span
          className={`task-badge task-badge--prio-${task.priority}`}
          title={`Priorytet: ${PRIORITY_LABEL[task.priority]}`}
        >
          {PRIORITY_LABEL[task.priority]}
        </span>
        {dueLabel ? (
          <span className={`task-badge task-badge--due-${due}`} title={`Termin: ${dueLabel}`}>
            {dueLabel}
          </span>
        ) : null}
        {showStatus ? (
          <span className={`task-badge task-badge--status-${task.status}`}>
            {STATUS_LABEL[task.status]}
          </span>
        ) : null}
        <button
          type="button"
          className="task-card__delete"
          onClick={() => onDelete(task)}
          disabled={busy}
          aria-label={`Usuń zadanie: ${task.title}`}
          title="Usuń"
        >
          &#x2715;
        </button>
      </div>
    </article>
  )
}
