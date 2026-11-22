// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * TaskModal — modal dodawania/edycji zadania. Pola: tytuł, notatki, status,
 * priorytet, termin (datetime-local). Walidacja prosta (tytuł wymagany).
 * Dostępność: role="dialog", aria-modal, focus na pierwszym polu, Esc zamyka,
 * zamknięcie kliknięciem w tło. Teksty po polsku, marka przez tokeny CSS.
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { TaskCreateData, TaskDto, TaskPriority, TaskStatus, TaskUpdateData } from './types'
import {
  PRIORITY_LABEL,
  PRIORITY_ORDER,
  STATUS_LABEL,
  STATUS_ORDER,
  fromDatetimeLocal,
  toDatetimeLocal,
} from './taskUtils'

interface Props {
  /** Zadanie do edycji lub null dla nowego. */
  task: TaskDto | null
  /** Domyślny status dla nowego zadania (np. kolumna, w której kliknięto „+”). */
  defaultStatus?: TaskStatus
  saving?: boolean
  onClose: () => void
  onCreate: (data: TaskCreateData) => void
  onUpdate: (taskId: string, data: TaskUpdateData) => void
}

export function TaskModal({ task, defaultStatus, saving, onClose, onCreate, onUpdate }: Props) {
  const isEdit = !!task
  const titleId = useId()
  const firstFieldRef = useRef<HTMLInputElement>(null)

  const [title, setTitle] = useState(task?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? defaultStatus ?? 'todo')
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal')
  const [dueLocal, setDueLocal] = useState<string>(toDatetimeLocal(task?.dueAt ?? null))
  const [error, setError] = useState<string | null>(null)

  // Focus na pierwszym polu po otwarciu.
  useEffect(() => {
    firstFieldRef.current?.focus()
  }, [])

  // Esc zamyka modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setError('Tytuł jest wymagany.')
      firstFieldRef.current?.focus()
      return
    }
    const dueAt = fromDatetimeLocal(dueLocal)
    if (isEdit && task) {
      const data: TaskUpdateData = {
        title: trimmed,
        notes: notes.trim() ? notes.trim() : null,
        status,
        priority,
        dueAt,
      }
      onUpdate(task.id, data)
    } else {
      const data: TaskCreateData = {
        title: trimmed,
        notes: notes.trim() || undefined,
        status,
        priority,
        dueAt,
      }
      onCreate(data)
    }
  }

  return (
    <div className="task-modal__backdrop" onMouseDown={onClose}>
      <div
        className="task-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="task-modal__head">
          <h2 id={titleId} className="task-modal__title">
            {isEdit ? 'Edytuj zadanie' : 'Nowe zadanie'}
          </h2>
          <button
            type="button"
            className="task-modal__close"
            onClick={onClose}
            aria-label="Zamknij okno"
          >
            &#x2715;
          </button>
        </div>

        <form className="task-form" onSubmit={submit}>
          <label className="task-field">
            <span className="task-field__label">Tytuł</span>
            <input
              ref={firstFieldRef}
              type="text"
              className="task-input"
              value={title}
              maxLength={300}
              onChange={(e) => {
                setTitle(e.target.value)
                if (error) setError(null)
              }}
              aria-invalid={!!error}
              aria-describedby={error ? `${titleId}-err` : undefined}
              required
            />
          </label>
          {error ? (
            <p id={`${titleId}-err`} className="task-form__error" role="alert">
              {error}
            </p>
          ) : null}

          <label className="task-field">
            <span className="task-field__label">Notatki</span>
            <textarea
              className="task-input task-input--area"
              value={notes}
              maxLength={10000}
              rows={3}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <div className="task-form__row">
            <label className="task-field">
              <span className="task-field__label">Status</span>
              <select
                className="task-input"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
              >
                {STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>

            <label className="task-field">
              <span className="task-field__label">Priorytet</span>
              <select
                className="task-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                {PRIORITY_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="task-field">
            <span className="task-field__label">Termin</span>
            <div className="task-due-row">
              <input
                type="datetime-local"
                className="task-input"
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
              />
              {dueLocal ? (
                <button
                  type="button"
                  className="task-btn task-btn--ghost"
                  onClick={() => setDueLocal('')}
                >
                  Wyczyść
                </button>
              ) : null}
            </div>
          </label>

          <div className="task-modal__actions">
            <button type="button" className="task-btn task-btn--ghost" onClick={onClose}>
              Anuluj
            </button>
            <button type="submit" className="task-btn task-btn--primary" disabled={saving}>
              {saving ? 'Zapisywanie…' : isEdit ? 'Zapisz' : 'Dodaj'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
