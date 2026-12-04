// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ContactCard — prawa kolumna: karta szczegółów wybranego kontaktu z akcjami
 * (edytuj / usuń / wyślij e-mail). E-maile i telefony jako odnośniki mailto:/tel:.
 *
 * Dostępność: nagłówek h2 dla nazwy, sekcje z tytułami, akcje jako <button>,
 * przycisk powrotu (widoczny w układzie wąskim) z aria-label.
 */
import type { ContactDto } from './types'
import { Icon } from '../../lib/Icon'

interface Props {
  contact: ContactDto | null
  loading: boolean
  error: boolean
  onEdit: () => void
  onDelete: () => void
  onBack: () => void
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2)
  return (parts[0][0] ?? '') + (parts[parts.length - 1][0] ?? '')
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}

export function ContactCard({ contact, loading, error, onEdit, onDelete, onBack }: Props) {
  if (loading) {
    return (
      <section className="ct-card" aria-label="Karta kontaktu">
        <div className="ct-card__empty" role="status">
          Wczytywanie kontaktu…
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="ct-card" aria-label="Karta kontaktu">
        <div className="ct-card__empty ct-status--error" role="alert">
          Nie udało się wczytać kontaktu.
        </div>
      </section>
    )
  }

  if (!contact) {
    return (
      <section className="ct-card" aria-label="Karta kontaktu">
        <div className="ct-card__empty">
          Wybierz kontakt z listy, aby zobaczyć szczegóły.
        </div>
      </section>
    )
  }

  const org =
    contact.org && contact.title
      ? `${contact.title}, ${contact.org}`
      : contact.org || contact.title || ''

  return (
    <section className="ct-card" aria-label={`Karta kontaktu: ${contact.displayName}`}>
      <div className="ct-card__head">
        <span className="ct-card__avatar" aria-hidden="true">
          {initials(contact.displayName)}
        </span>
        <div style={{ minWidth: 0 }}>
          <h2 className="ct-card__title">{contact.displayName}</h2>
          {org && <p className="ct-card__org">{org}</p>}
        </div>
      </div>

      <div className="ct-card__actions">
        <button type="button" className="btn btn--ghost ct-back" onClick={onBack} aria-label="Wróć do listy">
          ← Lista
        </button>
        {contact.emails[0] && (
          <a className="btn btn--gold" href={`mailto:${contact.emails[0]}`}>
            <Icon name="mail" size={15} /> Napisz
          </a>
        )}
        <button type="button" className="btn btn--primary" onClick={onEdit}>
          Edytuj
        </button>
        <button type="button" className="btn btn--ghost" onClick={onDelete}>
          Usuń
        </button>
      </div>

      <div className="ct-card__body">
        {contact.emails.length > 0 && (
          <div className="ct-section">
            <h3 className="ct-section__title">E-mail</h3>
            {contact.emails.map((e) => (
              <div className="ct-field-row" key={e}>
                <span className="ct-field-row__label">E-mail</span>
                <span className="ct-field-row__value">
                  <a href={`mailto:${e}`}>{e}</a>
                </span>
              </div>
            ))}
          </div>
        )}

        {contact.phones.length > 0 && (
          <div className="ct-section">
            <h3 className="ct-section__title">Telefon</h3>
            {contact.phones.map((p) => (
              <div className="ct-field-row" key={p}>
                <span className="ct-field-row__label">Telefon</span>
                <span className="ct-field-row__value">
                  <a href={`tel:${p.replace(/\s+/g, '')}`}>{p}</a>
                </span>
              </div>
            ))}
          </div>
        )}

        {(contact.firstName || contact.lastName) && (
          <div className="ct-section">
            <h3 className="ct-section__title">Dane osobowe</h3>
            {contact.firstName && (
              <div className="ct-field-row">
                <span className="ct-field-row__label">Imię</span>
                <span className="ct-field-row__value">{contact.firstName}</span>
              </div>
            )}
            {contact.lastName && (
              <div className="ct-field-row">
                <span className="ct-field-row__label">Nazwisko</span>
                <span className="ct-field-row__value">{contact.lastName}</span>
              </div>
            )}
          </div>
        )}

        {contact.tags.length > 0 && (
          <div className="ct-section">
            <h3 className="ct-section__title">Tagi</h3>
            <div className="ct-tags">
              {contact.tags.map((t) => (
                <span className="ct-tag" key={t}>
                  {t}
                </span>
              ))}
            </div>
          </div>
        )}

        {contact.notes && (
          <div className="ct-section">
            <h3 className="ct-section__title">Notatki</h3>
            <p className="ct-notes">{contact.notes}</p>
          </div>
        )}

        <div className="ct-section">
          <h3 className="ct-section__title">Informacje</h3>
          <div className="ct-field-row">
            <span className="ct-field-row__label">Utworzono</span>
            <span className="ct-field-row__value">{fmtDate(contact.createdAt)}</span>
          </div>
          <div className="ct-field-row">
            <span className="ct-field-row__label">Zmieniono</span>
            <span className="ct-field-row__value">{fmtDate(contact.updatedAt)}</span>
          </div>
        </div>
      </div>
    </section>
  )
}
