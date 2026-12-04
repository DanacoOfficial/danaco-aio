// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Modal dodawania/edycji konta pocztowego (IMAP/SMTP). Po wpisaniu adresu
 * proponuje preset dostawcy (autouzupełnienie hostów/portów). Pozwala
 * przetestować połączenie przed zapisem (ad-hoc) lub na zapisanym koncie.
 * Hasło wysyłane do API tylko gdy podane (przy edycji puste = bez zmiany).
 */
import { useEffect, useRef, useState } from 'react'
import type { AccountFormData, MailAccount } from './types'
import { mailApi } from './mailApi'
import { errorMessage } from '../../lib/api'
import { usePresets } from './hooks'

interface AccountModalProps {
  account: MailAccount | null // null = nowe konto
  onClose: () => void
  onSaved: () => void
}

interface FormState {
  label: string
  email: string
  fromName: string
  replyTo: string
  imapHost: string
  imapPort: string
  imapSecure: boolean
  smtpHost: string
  smtpPort: string
  smtpSecure: boolean
  smtpStarttls: boolean
  username: string
  password: string
  color: string
}

function initialState(a: MailAccount | null): FormState {
  return {
    label: a?.label ?? '',
    email: a?.email ?? '',
    fromName: a?.fromName ?? '',
    replyTo: a?.replyTo ?? '',
    imapHost: a?.imapHost ?? '',
    imapPort: a ? String(a.imapPort) : '993',
    imapSecure: a?.imapSecure ?? true,
    smtpHost: a?.smtpHost ?? '',
    smtpPort: a ? String(a.smtpPort) : '587',
    smtpSecure: a?.smtpSecure ?? false,
    smtpStarttls: a?.smtpStarttls ?? true,
    username: a?.username ?? '',
    password: '',
    color: a?.color ?? '#0084b2',
  }
}

export function AccountModal({ account, onClose, onSaved }: AccountModalProps) {
  const isEdit = !!account
  const [f, setF] = useState<FormState>(() => initialState(account))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [test, setTest] = useState<{ imap?: boolean; smtp?: boolean } | null>(null)
  const presetsQ = usePresets()
  const autofilledFor = useRef<string>('')

  // Autouzupełnienie presetu na podstawie domeny adresu (tylko gdy hosty puste).
  useEffect(() => {
    const email = f.email.trim().toLowerCase()
    const domain = email.split('@')[1]
    if (!domain || !presetsQ.data) return
    if (autofilledFor.current === domain) return
    if (f.imapHost && f.smtpHost) return
    const p =
      presetsQ.data.find((x) => x.domains.includes(domain)) ??
      presetsQ.data.find((x) => x.id === 'ovh')
    if (!p) return
    autofilledFor.current = domain
    setF((prev) => ({
      ...prev,
      imapHost: prev.imapHost || p.imapHost,
      imapPort: prev.imapHost ? prev.imapPort : String(p.imapPort),
      imapSecure: prev.imapHost ? prev.imapSecure : p.imapSecure,
      smtpHost: prev.smtpHost || p.smtpHost,
      smtpPort: prev.smtpHost ? prev.smtpPort : String(p.smtpPort),
      smtpSecure: prev.smtpHost ? prev.smtpSecure : p.smtpSecure,
      smtpStarttls: prev.smtpHost ? prev.smtpStarttls : p.smtpStarttls,
      username: prev.username || email,
    }))
  }, [f.email, presetsQ.data, f.imapHost, f.smtpHost, f.imapPort, f.smtpPort, f.imapSecure, f.smtpSecure, f.smtpStarttls])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setF((prev) => ({ ...prev, [key]: value }))
  }

  function buildPayload(): AccountFormData {
    return {
      label: f.label || undefined,
      email: f.email.trim(),
      fromName: f.fromName || undefined,
      replyTo: f.replyTo || undefined,
      imapHost: f.imapHost.trim(),
      imapPort: Number(f.imapPort) || 993,
      imapSecure: f.imapSecure,
      smtpHost: f.smtpHost.trim(),
      smtpPort: Number(f.smtpPort) || 587,
      smtpSecure: f.smtpSecure,
      smtpStarttls: f.smtpStarttls,
      username: f.username.trim(),
      password: f.password || undefined,
      color: f.color,
    }
  }

  async function handleTest() {
    setError(null)
    setTest(null)
    setBusy(true)
    try {
      const r =
        isEdit && !f.password
          ? await mailApi.testAccount(account.id)
          : await mailApi.testAdHoc(buildPayload())
      setTest({ imap: r.imap?.ok, smtp: r.smtp?.ok })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function handleSave() {
    setError(null)
    if (!f.email.trim() || !f.imapHost.trim() || !f.smtpHost.trim() || !f.username.trim()) {
      setError('Uzupełnij adres, hosty IMAP/SMTP oraz nazwę użytkownika.')
      return
    }
    if (!isEdit && !f.password) {
      setError('Podaj hasło konta.')
      return
    }
    setBusy(true)
    try {
      if (isEdit) {
        const payload = buildPayload()
        if (!f.password) delete (payload as Partial<AccountFormData>).password
        await mailApi.updateAccount(account.id, payload)
      } else {
        await mailApi.createAccount(buildPayload())
      }
      onSaved()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="modal mail-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mail-account-title"
      >
        <h2 className="modal__title" id="mail-account-title">
          {isEdit ? 'Edytuj konto pocztowe' : 'Dodaj konto pocztowe'}
        </h2>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        {test && (
          <div className="mail-test-result" role="status">
            <span className={test.imap ? 'mail-test-result__ok' : 'mail-test-result__fail'}>
              IMAP: {test.imap ? 'OK' : 'błąd'}
            </span>
            <span className={test.smtp ? 'mail-test-result__ok' : 'mail-test-result__fail'}>
              SMTP: {test.smtp ? 'OK' : 'błąd'}
            </span>
          </div>
        )}

        <div className="mail-form-grid">
          <div className="field field--full">
            <label htmlFor="acc-email">Adres e-mail</label>
            <input
              id="acc-email"
              className="input"
              type="email"
              value={f.email}
              onChange={(e) => set('email', e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="field">
            <label htmlFor="acc-label">Etykieta konta</label>
            <input id="acc-label" className="input" value={f.label} onChange={(e) => set('label', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="acc-fromname">Nazwa nadawcy</label>
            <input
              id="acc-fromname"
              className="input"
              value={f.fromName}
              onChange={(e) => set('fromName', e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-username">Nazwa użytkownika</label>
            <input
              id="acc-username"
              className="input"
              value={f.username}
              onChange={(e) => set('username', e.target.value)}
              autoComplete="username"
            />
          </div>
          <div className="field">
            <label htmlFor="acc-password">{isEdit ? 'Hasło (puste = bez zmiany)' : 'Hasło'}</label>
            <input
              id="acc-password"
              className="input"
              type="password"
              value={f.password}
              onChange={(e) => set('password', e.target.value)}
              autoComplete="new-password"
            />
          </div>

          <div className="field">
            <label htmlFor="acc-imaphost">Host IMAP</label>
            <input id="acc-imaphost" className="input" value={f.imapHost} onChange={(e) => set('imapHost', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="acc-imapport">Port IMAP</label>
            <input
              id="acc-imapport"
              className="input"
              inputMode="numeric"
              value={f.imapPort}
              onChange={(e) => set('imapPort', e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="acc-smtphost">Host SMTP</label>
            <input id="acc-smtphost" className="input" value={f.smtpHost} onChange={(e) => set('smtpHost', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="acc-smtpport">Port SMTP</label>
            <input
              id="acc-smtpport"
              className="input"
              inputMode="numeric"
              value={f.smtpPort}
              onChange={(e) => set('smtpPort', e.target.value)}
            />
          </div>

          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={f.imapSecure}
                onChange={(e) => set('imapSecure', e.target.checked)}
              />{' '}
              IMAP: SSL/TLS
            </label>
          </div>
          <div className="field">
            <label>
              <input
                type="checkbox"
                checked={f.smtpStarttls}
                onChange={(e) => set('smtpStarttls', e.target.checked)}
              />{' '}
              SMTP: STARTTLS
            </label>
            <label>
              <input
                type="checkbox"
                checked={f.smtpSecure}
                onChange={(e) => set('smtpSecure', e.target.checked)}
              />{' '}
              SMTP: SSL/TLS (port 465)
            </label>
          </div>

          <div className="field">
            <label htmlFor="acc-replyto">Odpowiedz do (Reply-To)</label>
            <input id="acc-replyto" className="input" value={f.replyTo} onChange={(e) => set('replyTo', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="acc-color">Kolor konta</label>
            <input
              id="acc-color"
              className="input"
              type="color"
              value={f.color}
              onChange={(e) => set('color', e.target.value)}
            />
          </div>
        </div>

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={handleTest} disabled={busy} style={{ marginRight: 'auto' }}>
            {busy ? 'Pracuję…' : 'Testuj połączenie'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
            Anuluj
          </button>
          <button type="button" className="btn btn--primary" onClick={handleSave} disabled={busy}>
            {isEdit ? 'Zapisz zmiany' : 'Dodaj konto'}
          </button>
        </div>
      </div>
    </div>
  )
}
