// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Modal ustawień poczty: lista kont (edycja/usunięcie), dodanie konta,
 * preferencje widoku (gęstość listy) zapisywane przez /api/mail/prefs.
 */
import { useState } from 'react'
import type { MailAccount, MailPrefs } from './types'
import { mailApi } from './mailApi'
import { errorMessage } from '../../lib/api'

interface SettingsModalProps {
  accounts: MailAccount[]
  prefs: MailPrefs
  onClose: () => void
  onEditAccount: (a: MailAccount) => void
  onAddAccount: () => void
  onAccountsChanged: () => void
  onSavePrefs: (p: MailPrefs) => void
}

export function SettingsModal({
  accounts,
  prefs,
  onClose,
  onEditAccount,
  onAddAccount,
  onAccountsChanged,
  onSavePrefs,
}: SettingsModalProps) {
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function handleDelete(a: MailAccount) {
    if (!window.confirm(`Usunąć konto ${a.email}? Tej operacji nie można cofnąć.`)) return
    setError(null)
    setBusyId(a.id)
    try {
      await mailApi.deleteAccount(a.id)
      onAccountsChanged()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal mail-modal--wide" role="dialog" aria-modal="true" aria-labelledby="mail-settings-title">
        <h2 className="modal__title" id="mail-settings-title">
          Ustawienia poczty
        </h2>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <h3 style={{ margin: '4px 0 8px', fontSize: 14 }}>Konta pocztowe</h3>
        <ul className="mail-accounts-list">
          {accounts.length === 0 && <li>Brak kont. Dodaj pierwsze konto, aby korzystać z poczty.</li>}
          {accounts.map((a) => (
            <li key={a.id}>
              <span className="mail-accounts-list__dot" style={{ background: a.color || '#0084b2' }} aria-hidden="true" />
              <span className="mail-accounts-list__info">
                <strong>{a.label || a.email}</strong>
                <span className="mail-accounts-list__email"> · {a.email}</span>
              </span>
              <button type="button" className="btn btn--ghost" onClick={() => onEditAccount(a)}>
                Edytuj
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => handleDelete(a)}
                disabled={busyId === a.id}
              >
                {busyId === a.id ? 'Usuwanie…' : 'Usuń'}
              </button>
            </li>
          ))}
        </ul>

        <button type="button" className="btn btn--gold" onClick={onAddAccount}>
          ＋ Dodaj konto
        </button>

        <h3 style={{ margin: '20px 0 8px', fontSize: 14 }}>Widok</h3>
        <div className="field">
          <label htmlFor="mail-density">Gęstość listy</label>
          <select
            id="mail-density"
            className="input"
            value={prefs.density ?? 'comfortable'}
            onChange={(e) => onSavePrefs({ ...prefs, density: e.target.value as MailPrefs['density'] })}
          >
            <option value="comfortable">Komfortowa</option>
            <option value="compact">Kompaktowa</option>
          </select>
        </div>

        <div className="modal__actions">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Zamknij
          </button>
        </div>
      </div>
    </div>
  )
}
