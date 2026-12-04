// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Modal tworzenia / edycji / usuwania wydarzenia. Pola: tytuł, kalendarz,
 * data początku/końca (datetime-local lub date przy całodniowym), miejsce,
 * opis, kolor, prosta reguła powtarzania (rrule). Walidacja minimalna po stronie
 * UI (start <= koniec); pełna walidacja po stronie API (zod -> 400).
 * Dostępność: role=dialog, aria-modal, focus na pierwszym polu, Esc zamyka.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage } from '../../lib/api'
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from './hooks'
import type { CalendarDto, EventDto, EventFormData } from './types'
import {
  fromDateInputValue,
  fromLocalInputValue,
  startOfDay,
  toDateInputValue,
  toLocalInputValue,
} from './dateUtils'

/** Paleta marki + neutralne kolory wydarzeń (#RRGGBB). */
const EVENT_COLORS = [
  '#0084b2',
  '#fdd000',
  '#2E7D5B',
  '#9A2A2A',
  '#3A6EA5',
  '#7A4FA3',
  '#b89400',
  '#4B5B50',
] as const

/** Skrótowe presety rrule (RFC 5545). Brak = wydarzenie jednorazowe. */
const RRULE_PRESETS: { label: string; value: string }[] = [
  { label: 'Bez powtórzeń', value: '' },
  { label: 'Codziennie', value: 'FREQ=DAILY' },
  { label: 'Co tydzień', value: 'FREQ=WEEKLY' },
  { label: 'Co 2 tygodnie', value: 'FREQ=WEEKLY;INTERVAL=2' },
  { label: 'Co miesiąc', value: 'FREQ=MONTHLY' },
  { label: 'Co rok', value: 'FREQ=YEARLY' },
]

export interface EventModalProps {
  calendars: CalendarDto[]
  /** Edytowane wydarzenie (null = tworzenie). */
  event: EventDto | null
  /** Sugerowany start przy tworzeniu (np. kliknięty dzień). */
  initialStart?: Date | null
  /** Domyślny kalendarz dla nowego wydarzenia. */
  defaultCalendarId?: string | null
  onClose: () => void
}

export function EventModal({
  calendars,
  event,
  initialStart,
  defaultCalendarId,
  onClose,
}: EventModalProps) {
  const isEdit = !!event
  const create = useCreateEvent()
  const update = useUpdateEvent()
  const remove = useDeleteEvent()
  const firstFieldRef = useRef<HTMLInputElement>(null)

  // Stan początkowy z wydarzenia lub z sugerowanego startu (godzina pełna +1h).
  const init = useMemo(() => {
    if (event) {
      const s = new Date(event.startAt)
      const e = new Date(event.endAt)
      return {
        title: event.title,
        calendarId: event.calendarId,
        location: event.location ?? '',
        description: event.description ?? '',
        allDay: event.allDay,
        start: s,
        end: e,
        color: event.color ?? '',
        rrule: event.rrule ?? '',
      }
    }
    const base = initialStart ? new Date(initialStart) : new Date()
    if (!initialStart) base.setMinutes(0, 0, 0)
    else base.setHours(9, 0, 0, 0)
    const end = new Date(base)
    end.setHours(end.getHours() + 1)
    return {
      title: '',
      calendarId:
        defaultCalendarId ?? calendars.find((c) => c.isDefault)?.id ?? calendars[0]?.id ?? '',
      location: '',
      description: '',
      allDay: false,
      start: base,
      end,
      color: '',
      rrule: '',
    }
  }, [event, initialStart, defaultCalendarId, calendars])

  const [title, setTitle] = useState(init.title)
  const [calendarId, setCalendarId] = useState(init.calendarId)
  const [location, setLocation] = useState(init.location)
  const [description, setDescription] = useState(init.description)
  const [allDay, setAllDay] = useState(init.allDay)
  const [start, setStart] = useState<Date>(init.start)
  const [end, setEnd] = useState<Date>(init.end)
  const [color, setColor] = useState(init.color)
  const [rrule, setRrule] = useState(init.rrule)
  const [error, setError] = useState<string | null>(null)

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

  const busy = create.isPending || update.isPending || remove.isPending

  function handleStartChange(v: string) {
    const d = allDay ? fromDateInputValue(v) : fromLocalInputValue(v)
    if (Number.isNaN(d.getTime())) return
    setStart(d)
    // Przesuń koniec, gdy znalazłby się przed nowym początkiem.
    if (d.getTime() > end.getTime()) {
      const ne = new Date(d)
      if (!allDay) ne.setHours(ne.getHours() + 1)
      setEnd(ne)
    }
  }

  function handleEndChange(v: string) {
    const d = allDay ? fromDateInputValue(v) : fromLocalInputValue(v)
    if (Number.isNaN(d.getTime())) return
    setEnd(d)
  }

  function handleAllDayToggle(checked: boolean) {
    setAllDay(checked)
    if (checked) {
      setStart(startOfDay(start))
      setEnd(startOfDay(end))
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!title.trim()) {
      setError('Podaj tytuł wydarzenia.')
      return
    }
    if (start.getTime() > end.getTime()) {
      setError('Data zakończenia nie może być wcześniejsza niż rozpoczęcia.')
      return
    }
    const payload: EventFormData = {
      title: title.trim(),
      calendarId: calendarId || undefined,
      location: location.trim() || undefined,
      description: description.trim() || undefined,
      allDay,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      color: color || null,
      rrule: rrule || null,
    }
    try {
      if (isEdit && event) {
        await update.mutateAsync({ eventId: event.id, data: payload })
      } else {
        await create.mutateAsync(payload)
      }
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  async function handleDelete() {
    if (!event) return
    if (!window.confirm(`Usunąć wydarzenie „${event.title}"? Tej operacji nie można cofnąć.`)) return
    setError(null)
    try {
      await remove.mutateAsync(event.id)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const startValue = allDay ? toDateInputValue(start) : toLocalInputValue(start)
  const endValue = allDay ? toDateInputValue(end) : toLocalInputValue(end)

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <form
        className="modal cal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cal-event-title"
        onSubmit={handleSubmit}
      >
        <h2 className="modal__title" id="cal-event-title">
          {isEdit ? 'Edytuj wydarzenie' : 'Nowe wydarzenie'}
        </h2>

        {event?.recurring && (
          <p className="cal-hint">
            To wydarzenie należy do serii powtórzeń. Zmiany dotyczą całej serii.
          </p>
        )}

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className="field field--full">
          <label htmlFor="cal-f-title">Tytuł</label>
          <input
            id="cal-f-title"
            ref={firstFieldRef}
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={300}
            required
            autoComplete="off"
          />
        </div>

        <div className="cal-form-grid">
          <div className="field">
            <label htmlFor="cal-f-cal">Kalendarz</label>
            <select
              id="cal-f-cal"
              className="input"
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
            >
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.isDefault ? ' (domyślny)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="cal-f-allday" style={{ visibility: 'hidden' }}>
              Całodniowe
            </label>
            <label
              htmlFor="cal-f-allday"
              style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0' }}
            >
              <input
                id="cal-f-allday"
                type="checkbox"
                checked={allDay}
                onChange={(e) => handleAllDayToggle(e.target.checked)}
              />
              Wydarzenie całodniowe
            </label>
          </div>

          <div className="field">
            <label htmlFor="cal-f-start">Początek</label>
            <input
              id="cal-f-start"
              className="input"
              type={allDay ? 'date' : 'datetime-local'}
              value={startValue}
              onChange={(e) => handleStartChange(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label htmlFor="cal-f-end">Koniec</label>
            <input
              id="cal-f-end"
              className="input"
              type={allDay ? 'date' : 'datetime-local'}
              value={endValue}
              onChange={(e) => handleEndChange(e.target.value)}
              required
            />
          </div>

          <div className="field field--full">
            <label htmlFor="cal-f-loc">Miejsce</label>
            <input
              id="cal-f-loc"
              className="input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={300}
              autoComplete="off"
            />
          </div>

          <div className="field field--full">
            <label htmlFor="cal-f-rrule">Powtarzanie</label>
            <select
              id="cal-f-rrule"
              className="input"
              value={rrule}
              onChange={(e) => setRrule(e.target.value)}
            >
              {RRULE_PRESETS.map((p) => (
                <option key={p.value || 'none'} value={p.value}>
                  {p.label}
                </option>
              ))}
              {/* Gdy istniejąca reguła nie pasuje do presetów, pokaż ją jako wybraną. */}
              {rrule && !RRULE_PRESETS.some((p) => p.value === rrule) && (
                <option value={rrule}>Niestandardowa: {rrule}</option>
              )}
            </select>
          </div>

          <div className="field field--full">
            <label htmlFor="cal-f-desc">Opis</label>
            <textarea
              id="cal-f-desc"
              className="input"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={10000}
            />
          </div>

          <div className="field field--full">
            <span id="cal-f-color-label" className="field__label" style={{ display: 'block', marginBottom: 6 }}>
              Kolor
            </span>
            <div className="cal-color-row" role="group" aria-labelledby="cal-f-color-label">
              <button
                type="button"
                className="cal-swatch"
                style={{ background: 'transparent', border: '2px dashed var(--border)' }}
                aria-pressed={color === ''}
                aria-label="Domyślny kolor kalendarza"
                title="Domyślny (z kalendarza)"
                onClick={() => setColor('')}
              />
              {EVENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="cal-swatch"
                  style={{ background: c }}
                  aria-pressed={color.toLowerCase() === c.toLowerCase()}
                  aria-label={`Kolor ${c}`}
                  title={c}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="modal__actions">
          {isEdit && (
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleDelete}
              disabled={busy}
              style={{ color: 'var(--danger)' }}
            >
              {remove.isPending ? 'Usuwanie…' : 'Usuń'}
            </button>
          )}
          <span className="cal-modal__spacer" />
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Anuluj
          </button>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            {busy && !remove.isPending ? 'Zapisywanie…' : isEdit ? 'Zapisz' : 'Utwórz'}
          </button>
        </div>
      </form>
    </div>
  )
}
