// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sekcja "Profil i bezpieczeństwo" panelu admina.
 *  - dane konta (e-mail, nazwa, organizacja, rola),
 *  - PIN: ustaw / zmień / usuń (POST/DELETE /api/auth/pin),
 *  - passkeys: lista (GET /api/auth/webauthn/credentials) + dodaj
 *    (register/options -> navigator.credentials.create -> register/verify).
 *
 * Dostępność: <button>, role=alert dla błędów, modale z pułapką focusa.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../adminApi'
import { errorMessage } from '../../lib/api'
import { useAuth } from '../../auth/useAuth'
import { ConfirmDialog, Modal, SectionState, useToast } from '../ui'
import { createPasskey, isPasskeySupported } from '../webauthnRegister'
import { Icon } from '../../lib/Icon'

const PASSKEYS_KEY = ['admin', 'passkeys'] as const

export function ProfileSection() {
  const { user } = useAuth()
  const toast = useToast()
  const qc = useQueryClient()

  const [pinOpen, setPinOpen] = useState(false)
  const [pinRemoveOpen, setPinRemoveOpen] = useState(false)
  const [pinValue, setPinValue] = useState('')
  const [pinValue2, setPinValue2] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [addingPasskey, setAddingPasskey] = useState(false)

  const passkeysQuery = useQuery({
    queryKey: PASSKEYS_KEY,
    queryFn: ({ signal }) => adminApi.listPasskeys(signal),
    retry: false,
  })

  const setPinMutation = useMutation({
    mutationFn: (pin: string) => adminApi.setPin(pin),
    onSuccess: () => {
      toast.success('PIN został zapisany.')
      setPinOpen(false)
      setPinValue('')
      setPinValue2('')
    },
    onError: (e) => setPinError(errorMessage(e)),
  })

  const removePinMutation = useMutation({
    mutationFn: () => adminApi.removePin(),
    onSuccess: () => {
      toast.success('PIN został usunięty.')
      setPinRemoveOpen(false)
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  function submitPin(e: React.FormEvent) {
    e.preventDefault()
    setPinError(null)
    if (!/^\d{4,12}$/.test(pinValue)) {
      setPinError('PIN musi składać się z 4–12 cyfr.')
      return
    }
    if (pinValue !== pinValue2) {
      setPinError('Wpisane PIN-y różnią się.')
      return
    }
    setPinMutation.mutate(pinValue)
  }

  async function addPasskey() {
    if (!isPasskeySupported()) {
      toast.error('Ta przeglądarka nie obsługuje kluczy dostępu (passkey).')
      return
    }
    setAddingPasskey(true)
    try {
      const options = await adminApi.passkeyRegisterOptions()
      const credential = await createPasskey(options)
      const deviceName =
        (typeof navigator !== 'undefined' && navigator.platform) || 'Klucz dostępu'
      await adminApi.passkeyRegisterVerify(credential, deviceName)
      toast.success('Dodano nowy klucz dostępu (passkey).')
      await qc.invalidateQueries({ queryKey: PASSKEYS_KEY })
    } catch (e) {
      // Anulowanie przez użytkownika (NotAllowedError) nie jest błędem krytycznym.
      const name = (e as Error)?.name
      if (name === 'NotAllowedError' || name === 'AbortError') {
        toast.info('Dodawanie klucza zostało przerwane.')
      } else {
        toast.error(errorMessage(e))
      }
    } finally {
      setAddingPasskey(false)
    }
  }

  const credentials = passkeysQuery.data?.credentials ?? []

  return (
    <section aria-labelledby="sec-profile-title">
      <h1 className="admin-section__title" id="sec-profile-title">
        Profil i bezpieczeństwo
      </h1>
      <p className="admin-section__desc">
        Twoje dane konta oraz metody uwierzytelniania używane w całej platformie Danaco.
      </p>

      {/* Dane konta */}
      <div className="admin-card">
        <h2 className="admin-card__title">Dane konta</h2>
        <dl className="admin-card__meta" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px' }}>
          <dt>Imię i nazwisko</dt>
          <dd style={{ margin: 0, color: 'var(--fg)' }}>{user?.displayName ?? '—'}</dd>
          <dt>E-mail</dt>
          <dd style={{ margin: 0, color: 'var(--fg)' }}>{user?.email ?? '—'}</dd>
          <dt>Organizacja</dt>
          <dd style={{ margin: 0, color: 'var(--fg)' }}>{user?.tenant?.name ?? '—'}</dd>
          <dt>Rola</dt>
          <dd style={{ margin: 0, color: 'var(--fg)' }}>{user?.role ?? '—'}</dd>
        </dl>
      </div>

      {/* PIN */}
      <div className="admin-card">
        <div className="admin-card__head">
          <div>
            <h2 className="admin-card__title">Kod PIN</h2>
            <p className="admin-card__meta">
              Szybkie logowanie kodem PIN (4–12 cyfr). Ustaw lub zmień PIN w dowolnym momencie.
            </p>
          </div>
          <div className="admin-card__actions">
            <button type="button" className="btn btn--primary" onClick={() => { setPinError(null); setPinOpen(true) }}>
              Ustaw / zmień PIN
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setPinRemoveOpen(true)}>
              Usuń PIN
            </button>
          </div>
        </div>
      </div>

      {/* Passkeys */}
      <div className="admin-card">
        <div className="admin-card__head">
          <div>
            <h2 className="admin-card__title">Klucze dostępu (passkey)</h2>
            <p className="admin-card__meta">
              Bezhasłowe logowanie kluczem urządzenia (Windows Hello, Touch ID, klucz sprzętowy).
            </p>
          </div>
          <div className="admin-card__actions">
            <button
              type="button"
              className="btn btn--gold"
              onClick={() => void addPasskey()}
              disabled={addingPasskey || !isPasskeySupported()}
            >
              {addingPasskey ? 'Dodawanie…' : 'Dodaj klucz dostępu'}
            </button>
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          <SectionState
            loading={passkeysQuery.isLoading}
            error={passkeysQuery.isError ? errorMessage(passkeysQuery.error) : null}
            empty={credentials.length === 0}
            emptyText="Brak zarejestrowanych kluczy dostępu."
            onRetry={() => void passkeysQuery.refetch()}
          >
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {credentials.map((c) => (
                <li key={c.id} className="admin-card__head" style={{ alignItems: 'center' }}>
                  <span aria-hidden="true"><Icon name="key" size={18} /></span>
                  <div>
                    <strong>{c.deviceName || 'Klucz dostępu'}</strong>
                    <p className="admin-card__meta" style={{ marginTop: 2 }}>
                      Dodano: {new Date(c.createdAt).toLocaleString('pl-PL')}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </SectionState>
        </div>
      </div>

      {pinOpen && (
        <Modal title="Ustaw lub zmień PIN" onClose={() => setPinOpen(false)}>
          <form onSubmit={submitPin}>
            {pinError && (
              <div className="alert alert--error" role="alert">
                {pinError}
              </div>
            )}
            <div className="field">
              <label htmlFor="admin-pin">Nowy PIN (4–12 cyfr)</label>
              <input
                id="admin-pin"
                className="input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                value={pinValue}
                onChange={(e) => setPinValue(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="admin-pin2">Powtórz PIN</label>
              <input
                id="admin-pin2"
                className="input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                value={pinValue2}
                onChange={(e) => setPinValue2(e.target.value)}
                required
              />
            </div>
            <div className="modal__actions">
              <button type="button" className="btn btn--ghost" onClick={() => setPinOpen(false)}>
                Anuluj
              </button>
              <button type="submit" className="btn btn--primary" disabled={setPinMutation.isPending}>
                {setPinMutation.isPending ? 'Zapisywanie…' : 'Zapisz PIN'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {pinRemoveOpen && (
        <ConfirmDialog
          title="Usunąć PIN?"
          message="Po usunięciu nie będzie można logować się kodem PIN. Pozostaną hasło i klucze dostępu."
          confirmLabel="Usuń PIN"
          busy={removePinMutation.isPending}
          onConfirm={() => removePinMutation.mutate()}
          onCancel={() => setPinRemoveOpen(false)}
        />
      )}
    </section>
  )
}
