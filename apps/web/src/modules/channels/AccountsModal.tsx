// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * AccountsModal — zarządzanie kontami kanałów komunikatorów (/api/channels/accounts).
 * Lista kont (WhatsApp/Messenger/SMS) + formularz dodawania/edycji + test połączenia
 * i usuwanie. KLUCZOWE dla UX: jasna informacja, że WhatsApp i Messenger wymagają
 * poświadczeń Meta (token + identyfikatory: phoneNumberId / pageId, appSecret do webhooka).
 *
 * Token nigdy nie wraca z backendu (widok pokazuje tylko, czy jest ustawiony).
 * Dostępność: role=dialog, aria-modal, etykiety pól, focus-visible, Esc zamyka,
 * błędy/statusy aria-live. Teksty PL.
 */
import { useEffect, useId, useState } from 'react'
import { errorMessage } from '../../lib/api'
import {
  useAccounts,
  useCreateAccount,
  useDeleteAccount,
  useTestAccount,
  useUpdateAccount,
} from './hooks'
import type { ChannelAccountType, ChannelAccountView } from './types'
import { accountStatusLabel, accountTypeLabel } from './utils'

interface Props {
  onClose: () => void
}

interface FormState {
  id: string | null
  type: ChannelAccountType
  label: string
  phoneNumberId: string
  pageId: string
  appSecret: string
  senderId: string
  graphVersion: string
  token: string
}

const EMPTY_FORM: FormState = {
  id: null,
  type: 'whatsapp',
  label: '',
  phoneNumberId: '',
  pageId: '',
  appSecret: '',
  senderId: '',
  graphVersion: '',
  token: '',
}

/** Mapuje widok konta na stan formularza edycji (bez tokenu — pole puste). */
function toForm(acc: ChannelAccountView): FormState {
  return {
    id: acc.id,
    type: acc.type,
    label: acc.label,
    phoneNumberId: acc.config.phoneNumberId ?? '',
    pageId: acc.config.pageId ?? '',
    appSecret: '',
    senderId: acc.config.senderId ?? '',
    graphVersion: acc.config.graphVersion ?? '',
    token: '',
  }
}

export function AccountsModal({ onClose }: Props) {
  const baseId = useId()
  const accountsQ = useAccounts('')
  const accounts = accountsQ.data ?? []

  const createAccount = useCreateAccount()
  const updateAccount = useUpdateAccount()
  const deleteAccount = useDeleteAccount()
  const testAccount = useTestAccount()

  const [form, setForm] = useState<FormState | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  // Esc zamyka modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const isEdit = !!form?.id
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((cur) => (cur ? { ...cur, [k]: v } : cur))

  const startNew = () => {
    setFormError(null)
    setForm({ ...EMPTY_FORM })
  }
  const startEdit = (acc: ChannelAccountView) => {
    setFormError(null)
    setForm(toForm(acc))
  }
  const cancelForm = () => {
    setForm(null)
    setFormError(null)
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setFormError(null)

    // Walidacja kliencka spójna z backend zod (pełne komunikaty po stronie serwera).
    if (form.type === 'whatsapp' && !form.phoneNumberId.trim()) {
      setFormError('WhatsApp wymaga identyfikatora numeru (phoneNumberId).')
      return
    }
    if (form.type === 'messenger' && !form.pageId.trim()) {
      setFormError('Messenger wymaga identyfikatora strony (pageId).')
      return
    }
    if (!isEdit && !form.token.trim()) {
      setFormError('Token dostępu jest wymagany przy tworzeniu konta.')
      return
    }

    const config: Record<string, string> = {}
    if (form.phoneNumberId.trim()) config.phoneNumberId = form.phoneNumberId.trim()
    if (form.pageId.trim()) config.pageId = form.pageId.trim()
    if (form.appSecret.trim()) config.appSecret = form.appSecret.trim()
    if (form.senderId.trim()) config.senderId = form.senderId.trim()
    if (form.graphVersion.trim()) config.graphVersion = form.graphVersion.trim()

    try {
      if (isEdit && form.id) {
        await updateAccount.mutateAsync({
          id: form.id,
          input: {
            label: form.label || undefined,
            config,
            ...(form.token.trim() ? { token: form.token.trim() } : {}),
          },
        })
        setInfo('Zmiany konta zapisane.')
      } else {
        await createAccount.mutateAsync({
          type: form.type,
          label: form.label || undefined,
          config,
          token: form.token.trim(),
        })
        setInfo('Konto kanału utworzone.')
      }
      setForm(null)
    } catch (err) {
      setFormError(errorMessage(err))
    }
  }

  const onDelete = async (acc: ChannelAccountView) => {
    if (!window.confirm(`Usunąć konto „${acc.label || accountTypeLabel(acc.type)}”?`)) return
    try {
      await deleteAccount.mutateAsync(acc.id)
      if (form?.id === acc.id) setForm(null)
      setInfo('Konto usunięte.')
    } catch (err) {
      setInfo(errorMessage(err))
    }
  }

  const onTest = async (acc: ChannelAccountView) => {
    setInfo(null)
    try {
      const res = await testAccount.mutateAsync(acc.id)
      setInfo(
        res.connected
          ? `Połączenie OK (${accountTypeLabel(acc.type)}).`
          : `Test nieudany: ${res.detail ?? 'brak szczegółów'}.`,
      )
    } catch (err) {
      setInfo(errorMessage(err))
    }
  }

  const saving = createAccount.isPending || updateAccount.isPending

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="modal ch-accounts-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
      >
        <h2 className="modal__title" id={`${baseId}-title`}>
          Konta kanałów
        </h2>

        <p className="ch-meta-note" role="note">
          WhatsApp i Messenger wymagają poświadczeń <strong>Meta</strong> (token dostępu z
          WhatsApp Cloud API / Facebook Page oraz identyfikatory <code>phoneNumberId</code> /{' '}
          <code>pageId</code>). <code>appSecret</code> służy do weryfikacji podpisu webhooka.
          E-mail konfigurujesz w module Poczta.
        </p>

        {info && (
          <div className="alert" role="status" aria-live="polite">
            {info}
          </div>
        )}

        {/* ----- lista kont ----- */}
        {accountsQ.isLoading ? (
          <p className="ch-status">Wczytywanie kont…</p>
        ) : accountsQ.isError ? (
          <p className="ch-status ch-status--error" role="alert">
            Nie udało się wczytać kont kanałów.
          </p>
        ) : accounts.length === 0 ? (
          <p className="ch-status">Brak skonfigurowanych kont kanałów.</p>
        ) : (
          <ul className="ch-acc-list">
            {accounts.map((acc) => (
              <li key={acc.id} className="ch-acc-item">
                <div className="ch-acc-item__main">
                  <span className={`ch-badge ch-badge--${acc.type}`}>{accountTypeLabel(acc.type)}</span>
                  <span className="ch-acc-item__label">{acc.label || '(bez etykiety)'}</span>
                  <span className={`ch-acc-status ch-acc-status--${acc.status}`}>
                    {accountStatusLabel(acc.status)}
                  </span>
                </div>
                <div className="ch-acc-item__actions">
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => onTest(acc)}
                    disabled={testAccount.isPending}
                  >
                    Test
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => startEdit(acc)}>
                    Edytuj
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost ch-danger"
                    onClick={() => onDelete(acc)}
                    disabled={deleteAccount.isPending}
                  >
                    Usuń
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* ----- formularz dodawania/edycji ----- */}
        {!form ? (
          <div className="modal__actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Zamknij
            </button>
            <button type="button" className="btn btn--primary" onClick={startNew}>
              + Dodaj konto kanału
            </button>
          </div>
        ) : (
          <form className="ch-acc-form" onSubmit={onSubmit}>
            <h3 className="ch-acc-form__title">{isEdit ? 'Edytuj konto' : 'Nowe konto kanału'}</h3>

            {formError && (
              <div className="alert alert--error" role="alert">
                {formError}
              </div>
            )}

            <div className="ch-form-grid">
              <div className="field">
                <label htmlFor={`${baseId}-type`}>Typ kanału</label>
                <select
                  id={`${baseId}-type`}
                  className="input"
                  value={form.type}
                  onChange={(e) => set('type', e.target.value as ChannelAccountType)}
                  disabled={isEdit}
                >
                  <option value="whatsapp">WhatsApp</option>
                  <option value="messenger">Messenger</option>
                  <option value="sms">SMS</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor={`${baseId}-label`}>Etykieta</label>
                <input
                  id={`${baseId}-label`}
                  className="input"
                  value={form.label}
                  onChange={(e) => set('label', e.target.value)}
                  maxLength={120}
                />
              </div>

              {form.type === 'whatsapp' && (
                <div className="field">
                  <label htmlFor={`${baseId}-phone`}>phoneNumberId (Meta)</label>
                  <input
                    id={`${baseId}-phone`}
                    className="input"
                    value={form.phoneNumberId}
                    onChange={(e) => set('phoneNumberId', e.target.value)}
                  />
                </div>
              )}

              {form.type === 'messenger' && (
                <div className="field">
                  <label htmlFor={`${baseId}-page`}>pageId (Meta)</label>
                  <input
                    id={`${baseId}-page`}
                    className="input"
                    value={form.pageId}
                    onChange={(e) => set('pageId', e.target.value)}
                  />
                </div>
              )}

              {form.type === 'sms' && (
                <div className="field">
                  <label htmlFor={`${baseId}-sender`}>senderId (dostawca SMS)</label>
                  <input
                    id={`${baseId}-sender`}
                    className="input"
                    value={form.senderId}
                    onChange={(e) => set('senderId', e.target.value)}
                  />
                </div>
              )}

              {(form.type === 'whatsapp' || form.type === 'messenger') && (
                <>
                  <div className="field">
                    <label htmlFor={`${baseId}-secret`}>appSecret (webhook Meta)</label>
                    <input
                      id={`${baseId}-secret`}
                      className="input"
                      type="password"
                      value={form.appSecret}
                      onChange={(e) => set('appSecret', e.target.value)}
                      autoComplete="off"
                      placeholder={isEdit ? '(bez zmian)' : ''}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`${baseId}-graph`}>Wersja Graph (np. v21.0)</label>
                    <input
                      id={`${baseId}-graph`}
                      className="input"
                      value={form.graphVersion}
                      onChange={(e) => set('graphVersion', e.target.value)}
                      placeholder="v21.0"
                    />
                  </div>
                </>
              )}

              <div className="field field--full">
                <label htmlFor={`${baseId}-token`}>
                  Token dostępu {isEdit ? '(pozostaw puste, by nie zmieniać)' : '(wymagany)'}
                </label>
                <input
                  id={`${baseId}-token`}
                  className="input"
                  type="password"
                  value={form.token}
                  onChange={(e) => set('token', e.target.value)}
                  autoComplete="off"
                  placeholder={isEdit ? '(bez zmian)' : 'Token WABA / Page token / token SMS'}
                />
              </div>
            </div>

            <div className="modal__actions">
              <button type="button" className="btn btn--ghost" onClick={cancelForm} disabled={saving}>
                Anuluj
              </button>
              <button type="submit" className="btn btn--primary" disabled={saving}>
                {saving ? 'Zapisywanie…' : isEdit ? 'Zapisz zmiany' : 'Utwórz konto'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
