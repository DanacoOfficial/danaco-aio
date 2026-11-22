// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Sekcja "Kanały (komunikatory)" panelu admina.
 * Konta WhatsApp / Messenger / SMS przez /api/channels/accounts.
 * Pola zależne od typu konta; jasna informacja o wymaganych poświadczeniach Meta.
 *
 * Dostępność: <button>, modal z pułapką focusa, błędy w role=alert,
 * potwierdzenie usunięcia, test połączenia.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminApi,
  type ChannelAccountConfigInput,
  type ChannelAccountType,
  type ChannelAccountView,
} from '../adminApi'
import { errorMessage } from '../../lib/api'
import { ConfirmDialog, Modal, SectionState, useToast } from '../ui'

const CHANNELS_KEY = ['admin', 'channel-accounts'] as const

const TYPE_LABELS: Record<ChannelAccountType, string> = {
  whatsapp: 'WhatsApp Business',
  messenger: 'Messenger (Facebook)',
  sms: 'SMS',
}

export function ChannelsSection() {
  const toast = useToast()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<ChannelAccountView | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<ChannelAccountView | null>(null)
  const [testingId, setTestingId] = useState<string | null>(null)

  const accountsQuery = useQuery({
    queryKey: CHANNELS_KEY,
    queryFn: ({ signal }) => adminApi.listChannelAccounts(undefined, signal),
    retry: false,
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteChannelAccount(id),
    onSuccess: async () => {
      toast.success('Konto kanału zostało usunięte.')
      setToDelete(null)
      await qc.invalidateQueries({ queryKey: CHANNELS_KEY })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  async function testAccount(id: string) {
    setTestingId(id)
    try {
      const r = await adminApi.testChannelAccount(id)
      if (r.connected) toast.success(`Połączenie aktywne.${r.detail ? ` ${r.detail}` : ''}`)
      else toast.error(`Brak połączenia.${r.detail ? ` ${r.detail}` : ''}`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setTestingId(null)
    }
  }

  const accounts = accountsQuery.data?.accounts ?? []

  return (
    <section aria-labelledby="sec-channels-title">
      <h1 className="admin-section__title" id="sec-channels-title">
        Kanały (komunikatory)
      </h1>
      <p className="admin-section__desc">
        Konta WhatsApp, Messenger i SMS. Kanały Meta (WhatsApp/Messenger) wymagają poświadczeń
        z platformy Meta dla Firm: tokenu dostępu oraz identyfikatorów (phoneNumberId / pageId).
      </p>

      <div className="admin-section__bar">
        <button type="button" className="btn btn--primary" onClick={() => setEditing('new')}>
          + Dodaj kanał
        </button>
      </div>

      <SectionState
        loading={accountsQuery.isLoading}
        error={accountsQuery.isError ? errorMessage(accountsQuery.error) : null}
        empty={accounts.length === 0}
        emptyText="Brak skonfigurowanych kanałów."
        onRetry={() => void accountsQuery.refetch()}
      >
        {accounts.map((a) => (
          <div key={a.id} className="admin-card">
            <div className="admin-card__head">
              <div>
                <h2 className="admin-card__title">
                  {a.label || TYPE_LABELS[a.type]}{' '}
                  <span className="admin-pill">{TYPE_LABELS[a.type]}</span>
                </h2>
                <p className="admin-card__meta">
                  Status: {a.status} ·{' '}
                  {a.config.phoneNumberId ? `phoneNumberId: ${a.config.phoneNumberId} · ` : ''}
                  {a.config.pageId ? `pageId: ${a.config.pageId} · ` : ''}
                  {a.config.senderId ? `senderId: ${a.config.senderId} · ` : ''}
                  Token: {a.hasToken ? 'ustawiony' : 'brak'}
                </p>
              </div>
              <div className="admin-card__actions">
                <button
                  type="button"
                  className="btn btn--gold"
                  onClick={() => void testAccount(a.id)}
                  disabled={testingId === a.id}
                >
                  {testingId === a.id ? 'Test…' : 'Testuj'}
                </button>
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
        <ChannelAccountModal
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await qc.invalidateQueries({ queryKey: CHANNELS_KEY })
          }}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title="Usunąć kanał?"
          message={`Konto „${toDelete.label || TYPE_LABELS[toDelete.type]}” zostanie odłączone od platformy.`}
          busy={deleteMutation.isPending}
          onConfirm={() => deleteMutation.mutate(toDelete.id)}
          onCancel={() => setToDelete(null)}
        />
      )}
    </section>
  )
}

function ChannelAccountModal({
  account,
  onClose,
  onSaved,
}: {
  account: ChannelAccountView | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const isEdit = !!account
  const [type, setType] = useState<ChannelAccountType>(account?.type ?? 'whatsapp')
  const [label, setLabel] = useState(account?.label ?? '')
  const [token, setToken] = useState('')
  const [config, setConfig] = useState<ChannelAccountConfigInput>({
    phoneNumberId: account?.config.phoneNumberId,
    wabaId: account?.config.wabaId,
    pageId: account?.config.pageId,
    graphVersion: account?.config.graphVersion,
    senderId: account?.config.senderId,
  })
  const [error, setError] = useState<string | null>(null)

  function setCfg<K extends keyof ChannelAccountConfigInput>(key: K, value: ChannelAccountConfigInput[K]) {
    setConfig((c) => ({ ...c, [key]: value }))
  }

  function validate(): string | null {
    if (!isEdit && !token) return 'Token dostępu jest wymagany.'
    if (type === 'whatsapp' && !config.phoneNumberId) return 'WhatsApp wymaga phoneNumberId.'
    if (type === 'messenger' && !config.pageId) return 'Messenger wymaga pageId.'
    if (type === 'sms' && !config.senderId) return 'SMS wymaga identyfikatora nadawcy (senderId).'
    return null
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isEdit && account) {
        return adminApi.updateChannelAccount(account.id, {
          label: label || undefined,
          config,
          token: token || undefined,
        })
      }
      return adminApi.createChannelAccount({ type, label: label || undefined, config, token })
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Kanał zaktualizowany.' : 'Kanał dodany.')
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

  const isMeta = type === 'whatsapp' || type === 'messenger'

  return (
    <Modal title={isEdit ? 'Edytuj kanał' : 'Dodaj kanał'} onClose={onClose} wide>
      <form onSubmit={submit}>
        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="ch-type">Typ kanału</label>
          <select
            id="ch-type"
            className="input"
            value={type}
            disabled={isEdit}
            onChange={(e) => setType(e.target.value as ChannelAccountType)}
          >
            <option value="whatsapp">{TYPE_LABELS.whatsapp}</option>
            <option value="messenger">{TYPE_LABELS.messenger}</option>
            <option value="sms">{TYPE_LABELS.sms}</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="ch-label">Etykieta (opcjonalnie)</label>
          <input
            id="ch-label"
            className="input"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>

        {isMeta && (
          <p className="admin-hint">
            Poświadczenia pochodzą z Meta dla Firm (developers.facebook.com): token dostępu aplikacji
            oraz identyfikatory zasobu. Token jest przechowywany zaszyfrowany po stronie serwera.
          </p>
        )}

        {type === 'whatsapp' && (
          <div className="admin-form-grid">
            <div className="field">
              <label htmlFor="ch-phone">phoneNumberId</label>
              <input
                id="ch-phone"
                className="input"
                type="text"
                value={config.phoneNumberId ?? ''}
                onChange={(e) => setCfg('phoneNumberId', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="ch-waba">wabaId (opcjonalnie)</label>
              <input
                id="ch-waba"
                className="input"
                type="text"
                value={config.wabaId ?? ''}
                onChange={(e) => setCfg('wabaId', e.target.value)}
              />
            </div>
          </div>
        )}

        {type === 'messenger' && (
          <div className="field">
            <label htmlFor="ch-page">pageId</label>
            <input
              id="ch-page"
              className="input"
              type="text"
              value={config.pageId ?? ''}
              onChange={(e) => setCfg('pageId', e.target.value)}
            />
          </div>
        )}

        {type === 'sms' && (
          <div className="field">
            <label htmlFor="ch-sender">senderId (nadawca)</label>
            <input
              id="ch-sender"
              className="input"
              type="text"
              value={config.senderId ?? ''}
              onChange={(e) => setCfg('senderId', e.target.value)}
            />
          </div>
        )}

        {isMeta && (
          <div className="field">
            <label htmlFor="ch-graph">Wersja Graph API (opcjonalnie)</label>
            <input
              id="ch-graph"
              className="input"
              type="text"
              placeholder="np. v21.0"
              value={config.graphVersion ?? ''}
              onChange={(e) => setCfg('graphVersion', e.target.value)}
            />
          </div>
        )}

        <div className="field">
          <label htmlFor="ch-token">
            Token dostępu {isEdit ? '(zostaw puste, aby nie zmieniać)' : ''}
          </label>
          <input
            id="ch-token"
            className="input"
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </div>

        {isMeta && (
          <div className="field">
            <label htmlFor="ch-appsecret">
              App Secret {account?.config.appSecretSet ? '(ustawiony — wpisz, aby zmienić)' : '(opcjonalnie)'}
            </label>
            <input
              id="ch-appsecret"
              className="input"
              type="password"
              autoComplete="off"
              value={config.appSecret ?? ''}
              onChange={(e) => setCfg('appSecret', e.target.value)}
            />
          </div>
        )}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Anuluj
          </button>
          <button type="submit" className="btn btn--primary" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Zapisywanie…' : 'Zapisz'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
