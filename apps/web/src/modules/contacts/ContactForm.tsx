// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ContactForm — modal tworzenia/edycji kontaktu. Pola: nazwa wyświetlana
 * (wymagana), imię/nazwisko, organizacja, stanowisko, wiele e-maili/telefonów,
 * tagi, notatki. Walidacja podstawowa po stronie klienta (zgodnie z backend zod),
 * błędy serwera mapowane na czytelny komunikat (lib/api errorMessage).
 *
 * Dostępność: <button> nie <div>, etykiety powiązane z polami (htmlFor/id),
 * focus-visible, aria-live dla błędów, Esc zamyka.
 */
import { useEffect, useId, useMemo, useState } from 'react'
import { errorMessage } from '../../lib/api'
import { useCreateContact, useUpdateContact } from './hooks'
import type { ContactDto, ContactFormData } from './types'

interface Props {
  contact: ContactDto | null
  onClose: () => void
  onSaved: (contact: ContactDto) => void
}

/** Pole listowe (emaile/telefony/tagi) z dodawaniem/usuwaniem wierszy. */
function MultiField(props: {
  legend: string
  values: string[]
  onChange: (next: string[]) => void
  placeholder: string
  type?: string
  addLabel: string
}) {
  const { legend, values, onChange, placeholder, type = 'text', addLabel } = props
  const rows = values.length > 0 ? values : ['']

  const setAt = (i: number, v: string) => {
    const next = rows.slice()
    next[i] = v
    onChange(next)
  }
  const removeAt = (i: number) => {
    const next = rows.slice()
    next.splice(i, 1)
    onChange(next.length > 0 ? next : [])
  }

  return (
    <fieldset className="field ct-field--full" style={{ border: 0, margin: 0, padding: 0 }}>
      <legend style={{ fontWeight: 600, fontSize: 13, color: 'var(--fg-muted)', padding: 0 }}>
        {legend}
      </legend>
      <div className="ct-multi">
        {rows.map((v, i) => (
          <div className="ct-multi__row" key={i}>
            <input
              className="ct-input"
              type={type}
              value={v}
              placeholder={placeholder}
              onChange={(e) => setAt(i, e.target.value)}
              aria-label={`${legend} ${i + 1}`}
            />
            <button
              type="button"
              className="ct-iconbtn"
              onClick={() => removeAt(i)}
              aria-label={`Usuń: ${legend} ${i + 1}`}
            >
              ×
            </button>
          </div>
        ))}
        <div>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => onChange([...rows, ''])}
          >
            ＋ {addLabel}
          </button>
        </div>
      </div>
    </fieldset>
  )
}

export function ContactForm({ contact, onClose, onSaved }: Props) {
  const isEdit = !!contact
  const create = useCreateContact()
  const update = useUpdateContact()
  const titleId = useId()

  const [displayName, setDisplayName] = useState(contact?.displayName ?? '')
  const [firstName, setFirstName] = useState(contact?.firstName ?? '')
  const [lastName, setLastName] = useState(contact?.lastName ?? '')
  const [org, setOrg] = useState(contact?.org ?? '')
  const [title, setTitle] = useState(contact?.title ?? '')
  const [emails, setEmails] = useState<string[]>(contact?.emails ?? [])
  const [phones, setPhones] = useState<string[]>(contact?.phones ?? [])
  const [tagsText, setTagsText] = useState((contact?.tags ?? []).join(', '))
  const [notes, setNotes] = useState(contact?.notes ?? '')
  const [error, setError] = useState<string | null>(null)

  // Esc zamyka modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const saving = create.isPending || update.isPending

  const cleanList = (arr: string[]) =>
    Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)))

  const parsedTags = useMemo(
    () => cleanList(tagsText.split(',')),
    [tagsText],
  )

  const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const name = displayName.trim()
    if (!name) {
      setError('Nazwa wyświetlana jest wymagana.')
      return
    }
    const cleanedEmails = cleanList(emails)
    const badEmail = cleanedEmails.find((x) => !isValidEmail(x))
    if (badEmail) {
      setError(`Nieprawidłowy adres e-mail: ${badEmail}`)
      return
    }

    const payload: ContactFormData = {
      displayName: name,
      firstName: firstName.trim() || undefined,
      lastName: lastName.trim() || undefined,
      org: org.trim() || undefined,
      title: title.trim() || undefined,
      emails: cleanedEmails,
      phones: cleanList(phones),
      tags: parsedTags,
      notes: notes.trim() || undefined,
    }

    try {
      const saved = isEdit
        ? await update.mutateAsync({ contactId: contact!.id, data: payload })
        : await create.mutateAsync(payload)
      onSaved(saved)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal ct-form-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 className="modal__title" id={titleId}>
          {isEdit ? 'Edytuj kontakt' : 'Nowy kontakt'}
        </h2>

        {error && (
          <div className="alert alert--error" role="alert" aria-live="assertive">
            {error}
          </div>
        )}

        <form onSubmit={submit}>
          <div className="ct-form-grid">
            <div className="field ct-field--full">
              <label htmlFor="ct-displayName">
                Nazwa wyświetlana <span aria-hidden="true">*</span>
              </label>
              <input
                id="ct-displayName"
                className="ct-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor="ct-firstName">Imię</label>
              <input
                id="ct-firstName"
                className="ct-input"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ct-lastName">Nazwisko</label>
              <input
                id="ct-lastName"
                className="ct-input"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="ct-org">Organizacja</label>
              <input
                id="ct-org"
                className="ct-input"
                value={org}
                onChange={(e) => setOrg(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ct-title">Stanowisko</label>
              <input
                id="ct-title"
                className="ct-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <MultiField
              legend="Adresy e-mail"
              values={emails}
              onChange={setEmails}
              placeholder="np. jan@firma.pl"
              type="email"
              addLabel="Dodaj e-mail"
            />

            <MultiField
              legend="Telefony"
              values={phones}
              onChange={setPhones}
              placeholder="np. +48 600 100 200"
              type="tel"
              addLabel="Dodaj telefon"
            />

            <div className="field ct-field--full">
              <label htmlFor="ct-tags">Tagi (oddzielone przecinkami)</label>
              <input
                id="ct-tags"
                className="ct-input"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="np. klient, VIP, dostawca"
              />
            </div>

            <div className="field ct-field--full">
              <label htmlFor="ct-notes">Notatki</label>
              <textarea
                id="ct-notes"
                className="ct-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>
              Anuluj
            </button>
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? 'Zapisywanie…' : isEdit ? 'Zapisz zmiany' : 'Utwórz kontakt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
