// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sekcja "Konta e-mail" panelu admina.
 * Lista / dodaj / edytuj / usuń kont IMAP+SMTP (/api/mail/accounts).
 * Formularz: autouzupełnianie hostów presetem po e-mailu (/api/mail/preset),
 * test połączenia przed zapisem (/api/mail/accounts-test).
 *
 * Dostępność: <button>, modal z pułapką focusa, błędy w role=alert,
 * potwierdzenie usunięcia.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminApi,
  type MailAccount,
  type MailAccountFormData,
  type MailAccountTestResult,
} from '../adminApi'
import { errorMessage } from '../../lib/api'
import { ConfirmDialog, Modal, SectionState, useToast } from '../ui'

const MAIL_KEY = ['admin', 'mail-accounts'] as const

function emptyForm(): MailAccountFormData {
  return {
    label: '',
    email: '',
    fromName: '',
    imapHost: '',
    imapPort: 993,
    imapSecure: true,
    smtpHost: '',
    smtpPort: 465,
    smtpSecure: true,
    smtpStarttls: false,
    username: '',
    password: '',
  }
}

function fromAccount(a: MailAccount): MailAccountFormData {
  return {
    label: a.label,
    email: a.email,
    fromName: a.fromName,
    replyTo: a.replyTo,
    imapHost: a.imapHost,
    imapPort: a.imapPort,
    imapSecure: a.imapSecure,
    smtpHost: a.smtpHost,
    smtpPort: a.smtpPort,
    smtpSecure: a.smtpSecure,
    smtpStarttls: a.smtpStarttls,
    username: a.username,
    password: '',
  }
}

export function MailSection() {
  const toast = useToast()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<MailAccount | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<MailAccount | null>(null)

  const accountsQuery = useQuery({
    queryKey: MAIL_KEY,
    queryFn: ({ signal }) => adminApi.listMailAccounts(signal),
    retry: false,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteMailAccount(id),
    onSuccess: async () => {
      toast.success('Konto e-mail zostało usunięte.')
      setToDelete(null)
      await qc.invalidateQueries({ queryKey: MAIL_KEY })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const accounts = accountsQuery.data?.accounts ?? []

  return (
    <section aria-labelledby="sec-mail-title">
      <h1 className="admin-section__title" id="sec-mail-title">
        Konta e-mail
      </h1>
      <p className="admin-section__desc">
        Skrzynki IMAP/SMTP podłączone do platformy. Dane logowania są szyfrowane po stronie serwera.
      </p>

      <div className="admin-section__bar">
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>
          + Dodaj konto e-mail
        </button>
      </div>

      <SectionState
        loading={accountsQuery.isLoading}
        error={accountsQuery.isError ? errorMessage(accountsQuery.error) : null}
        empty={accounts.length === 0}
        emptyText="Brak skonfigurowanych kont e-mail."
        onRetry={() => void accountsQuery.refetch()}
      >
        {accounts.map((a) => (
          <div key={a.id} className="admin-card">
            <div className="admin-card__head">
              <div>
                <h2 className="admin-card__title">{a.label || a.email}</h2>
                <p className="admin-card__meta">
                  {a.email} · IMAP {a.imapHost}:{a.imapPort} · SMTP {a.smtpHost}:{a.smtpPort}
                </p>
              </div>
              <div className="admin-card__actions">
                <button type="button" className="btn btn--ghost" onClick={() => setEditing(a)}>
                  Edytuj
                </button>
                <button type="button" className="btn admin-btn--danger" onClick={() => setToDelete(a)}>
                  Usuń
                </button>
              </div>
            </div>
          </div>
        ))}
      </SectionState>

      {editing && (
        <MailAccountModal
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await qc.invalidateQueries({ queryKey: MAIL_KEY })
          }}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title="Usunąć konto e-mail?"
          message={`Konto ${toDelete.email} zostanie trwale odłączone od platformy.`}
          busy={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(toDelete.id)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </section>
  )
}

function MailAccountModal({
  account,
  onClose,
  onSaved,
}: {
  account: MailAccount | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const isEdit = !!account
  const [form, setForm] = useState<MailAccountFormData>(
    account ? fromAccount(account) : emptyForm(),
  )
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<MailAccountTestResult | null>(null)
  const [testing, setTesting] = useState(false)

  function set<K extends keyof MailAccountFormData>(key: K, value: MailAccountFormData[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function applyPreset(email: string) {
    if (!email.includes('@')) return
    try {
      const { preset } = await adminApi.mailPresetFor(email)
      if (!preset) return
      setForm((f) => ({
        ...f,
        imapHost: f.imapHost || preset.imapHost,
        imapPort: preset.imapPort,
        imapSecure: preset.imapSecure,
        smtpHost: f.smtpHost || preset.smtpHost,
        smtpPort: preset.smtpPort,
        smtpSecure: preset.smtpSecure,
        smtpStarttls: preset.smtpStarttls,
        username: f.username || email,
      }))
      toast.info(`Zastosowano ustawienia dostawcy: ${preset.name}.`)
    } catch {
      // brak presetu / błąd sieci — ignorujemy, użytkownik wypełni ręcznie
    }
  }

  function validate(): string | null {
    if (!form.email.includes('@')) return 'Podaj prawidłowy adres e-mail.'
    if (!form.imapHost || !form.smtpHost) return 'Uzupełnij hosty IMAP i SMTP.'
    if (!form.username) return 'Podaj nazwę użytkownika (zwykle adres e-mail).'
    if (!isEdit && !form.password) return 'Podaj hasło konta.'
    return null
  }

  async function runTest() {
    setError(null)
    setTestResult(null)
    const v = validate()
    if (v) {
      setError(v)
      return
    }
    setTesting(true)
    try {
      const result = await adminApi.testMailAdHoc(form)
      setTestResult(result)
      const ok = result.imap?.ok !== false && result.smtp?.ok !== false
      if (ok) toast.success('Połączenie przetestowane pomyślnie.')
      else toast.error('Test połączenia wykrył problemy — sprawdź szczegóły.')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setTesting(false)
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      // Przy edycji bez nowego hasła nie wysyłamy pustego pola.
      const payload: MailAccountFormData = { ...form }
      if (isEdit && !payload.password) delete payload.password
      if (isEdit && account) return adminApi.updateMailAccount(account.id, payload)
      return adminApi.createMailAccount(payload)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Konto zaktualizowane.' : 'Konto dodane.')
      onSaved()
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const v = validate()
    if (v) {
      setError(v)
      return
    }
    saveMutation.mutate()
  }

  return (
    <Modal title={isEdit ? 'Edytuj konto e-mail' : 'Dodaj konto e-mail'} onClose={onClose} wide>
      <form onSubmit={submit}>
        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}
        <div className="admin-form-grid">
          <div className="field field--full">
            <label htmlFor="mail-email">Adres e-mail</label>
            <input
              id="mail-email"
              className="input"
              type="email"
              required
              value={form.email}
              onChange={(e) => set('email', e.target.value)}
              onBlur={(e) => void applyPreset(e.target.value.trim())}
            />
          </div>
          <div className="field">
            <label htmlFor="mail-label">Etykieta (opcjonalnie)</label>
            <input
              id="mail-label"
              className="input"
              type="text"
              value={form.label ?? ''}
              onChange={(e) => set('label', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="mail-fromname">Nazwa nadawcy (opcjonalnie)</label>
            <input
              id="mail-fromname"
              className="input"
              type="text"
              value={form.fromName ?? ''}
              onChange={(e) => set('fromName', e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="mail-imaphost">Host IMAP</label>
            <input
              id="mail-imaphost"
              className="input"
              type="text"
              required
              value={form.imapHost}
              onChange={(e) => set('imapHost', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="mail-imapport">Port IMAP</label>
            <input
              id="mail-imapport"
              className="input"
              type="number"
              required
              value={form.imapPort}
              onChange={(e) => set('imapPort', Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="mail-smtphost">Host SMTP</label>
            <input
              id="mail-smtphost"
              className="input"
              type="text"
              required
              value={form.smtpHost}
              onChange={(e) => set('smtpHost', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="mail-smtpport">Port SMTP</label>
            <input
              id="mail-smtpport"
              className="input"
              type="number"
              required
              value={form.smtpPort}
              onChange={(e) => set('smtpPort', Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label htmlFor="mail-username">Nazwa użytkownika</label>
            <input
              id="mail-username"
              className="input"
              type="text"
              autoComplete="off"
              required
              value={form.username}
              onChange={(e) => set('username', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="mail-password">
              Hasło {isEdit ? '(zostaw puste, aby nie zmieniać)' : ''}
            </label>
            <input
              id="mail-password"
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.password ?? ''}
              onChange={(e) => set('password', e.target.value)}
            />
          </div>
        </div>

        <div className="admin-check">
          <input
            id="mail-imapsecure"
            type="checkbox"
            checked={form.imapSecure}
            onChange={(e) => set('imapSecure', e.target.checked)}
          />
          <label htmlFor="mail-imapsecure">IMAP przez SSL/TLS</label>
        </div>
        <div className="admin-check">
          <input
            id="mail-smtpsecure"
            type="checkbox"
            checked={form.smtpSecure}
            onChange={(e) => set('smtpSecure', e.target.checked)}
          />
          <label htmlFor="mail-smtpsecure">SMTP przez SSL/TLS</label>
        </div>
        <div className="admin-check">
          <input
            id="mail-starttls"
            type="checkbox"
            checked={form.smtpStarttls}
            onChange={(e) => set('smtpStarttls', e.target.checked)}
          />
          <label htmlFor="mail-starttls">SMTP STARTTLS</label>
        </div>

        {testResult && (
          <div className="admin-test-result" role="status">
            <div className="admin-test-result__row">
              <span className={`admin-pill ${testResult.imap?.ok !== false ? 'admin-pill--ok' : 'admin-pill--warn'}`}>
                IMAP {testResult.imap?.ok !== false ? 'OK' : 'błąd'}
              </span>
              {testResult.imap?.error && <span>{testResult.imap.error}</span>}
            </div>
            <div className="admin-test-result__row" style={{ marginTop: 6 }}>
              <span className={`admin-pill ${testResult.smtp?.ok !== false ? 'admin-pill--ok' : 'admin-pill--warn'}`}>
                SMTP {testResult.smtp?.ok !== false ? 'OK' : 'błąd'}
              </span>
              {testResult.smtp?.error && <span>{testResult.smtp.error}</span>}
            </div>
          </div>
        )}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Anuluj
          </button>
          <button type="button" className="btn btn--gold" onClick={() => void runTest()} disabled={testing}>
            {testing ? 'Testowanie…' : 'Testuj połączenie'}
          </button>
          <button type="submit" className="btn btn--primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Zapisywanie…' : 'Zapisz'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
