// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * MailApp — główny widok modułu poczty (układ 3-kolumnowy: foldery / lista /
 * panel czytania). Zarządza stanem: aktywne konto i folder, wybrana wiadomość,
 * wyszukiwanie, zaznaczenie wielokrotne, otwarte modale (edytor, konto,
 * ustawienia). Dane przez React Query (AbortController). Mutacje przez mailApi
 * z optymistycznym odświeżeniem listy/folderów.
 *
 * Spina pozostałe komponenty modułu. Tylko pliki w apps/web/src/modules/mail/.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import './mail.css'
import { Sidebar } from './Sidebar'
import { MessageList } from './MessageList'
import { ReadingPane } from './ReadingPane'
import { Compose } from './Compose'
import { AccountModal } from './AccountModal'
import { SettingsModal } from './SettingsModal'
import {
  useAccounts,
  useFolders,
  useInvalidateMailbox,
  useMessage,
  useMessages,
  usePrefs,
  useSavePrefs,
} from './hooks'
import { mailApi } from './mailApi'
import { errorMessage } from '../../lib/api'
import { buildComposeFromMessage, findSpecialFolder } from './utils'
import type { ComposeSeed, MailAccount, MailMessage } from './types'
import { Icon } from '../../lib/Icon'

const INBOX = 'INBOX'

export function MailApp() {
  const accountsQ = useAccounts()
  const prefsQ = usePrefs()
  const savePrefs = useSavePrefs()

  const [accountId, setAccountId] = useState<string | null>(null)
  const [folder, setFolder] = useState<string>(INBOX)
  const [activeUid, setActiveUid] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [toast, setToast] = useState<string | null>(null)

  // modale
  const [composeSeed, setComposeSeed] = useState<ComposeSeed | null>(null)
  const [accountModal, setAccountModal] = useState<MailAccount | null | 'new'>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const accounts = accountsQ.data ?? []

  // Inicjalizacja aktywnego konta/folderu z preferencji lub pierwszego konta.
  useEffect(() => {
    if (accountId || accounts.length === 0) return
    const pref = prefsQ.data?.lastAccountId
    const initial = accounts.find((a) => a.id === pref) ?? accounts[0]
    setAccountId(initial.id)
    if (prefsQ.data?.lastFolder) setFolder(prefsQ.data.lastFolder)
  }, [accounts, accountId, prefsQ.data])

  const foldersQ = useFolders(accountId)
  const folders = foldersQ.data ?? []

  const messagesQ = useMessages(accountId, folder, search)
  const messages = useMemo(
    () => (messagesQ.data?.pages ?? []).flatMap((p) => p.messages),
    [messagesQ.data],
  )
  const total = messagesQ.data?.pages?.[0]?.total ?? 0

  const messageQ = useMessage(accountId, folder, activeUid)
  const invalidateMailbox = useInvalidateMailbox(accountId)

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) ?? null,
    [accounts, accountId],
  )

  // Zapis ostatniego konta/folderu w preferencjach (best-effort).
  useEffect(() => {
    if (!accountId) return
    const cur = prefsQ.data ?? {}
    if (cur.lastAccountId === accountId && cur.lastFolder === folder) return
    savePrefs.mutate({ ...cur, lastAccountId: accountId, lastFolder: folder })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, folder])

  // Czyszczenie zaznaczenia przy zmianie folderu/konta/wyszukiwania.
  useEffect(() => {
    setSelected(new Set())
    setActiveUid(null)
  }, [accountId, folder, search])

  // Auto-ukrycie toasta.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const handleSelectAccount = useCallback((id: string) => {
    setAccountId(id)
    setFolder(INBOX)
    setSearch('')
  }, [])

  // ---------- operacje pojedyncze ----------
  const wrap = useCallback(
    async (fn: () => Promise<unknown>, okMsg?: string) => {
      try {
        await fn()
        invalidateMailbox()
        if (okMsg) setToast(okMsg)
      } catch (e) {
        setToast(errorMessage(e))
      }
    },
    [invalidateMailbox],
  )

  const toggleFlag = useCallback(
    (uid: number, value: boolean) => {
      if (!accountId) return
      void wrap(() => mailApi.setFlag(accountId, { folder, uid, flag: '\\Flagged', value }))
    },
    [accountId, folder, wrap],
  )

  const toggleSeen = useCallback(
    (uid: number, seen: boolean) => {
      if (!accountId) return
      void wrap(() => mailApi.setFlag(accountId, { folder, uid, flag: '\\Seen', value: seen }))
    },
    [accountId, folder, wrap],
  )

  const moveTo = useCallback(
    (uid: number, dest: string, okMsg: string) => {
      if (!accountId) return
      void wrap(async () => {
        await mailApi.move(accountId, { folder, uid, dest })
        if (uid === activeUid) setActiveUid(null)
      }, okMsg)
    },
    [accountId, folder, activeUid, wrap],
  )

  const removeMsg = useCallback(
    (uid: number) => {
      if (!accountId) return
      void wrap(async () => {
        await mailApi.remove(accountId, { folder, uid })
        if (uid === activeUid) setActiveUid(null)
      }, 'Usunięto wiadomość.')
    },
    [accountId, folder, activeUid, wrap],
  )

  const archiveOne = useCallback(
    (uid: number) => {
      const arch = findSpecialFolder(folders, '\\Archive')
      if (!arch) return setToast('Brak folderu Archiwum na tym koncie.')
      moveTo(uid, arch.path, 'Zarchiwizowano.')
    },
    [folders, moveTo],
  )

  const spamOne = useCallback(
    (uid: number) => {
      const junk = findSpecialFolder(folders, '\\Junk')
      if (!junk) return setToast('Brak folderu Spam na tym koncie.')
      moveTo(uid, junk.path, 'Przeniesiono do spamu.')
    },
    [folders, moveTo],
  )

  // ---------- operacje masowe (audyt K2) ----------
  const bulkUids = useMemo(() => Array.from(selected), [selected])

  const bulkRead = useCallback(
    (read: boolean) => {
      if (!accountId || bulkUids.length === 0) return
      void wrap(
        () => mailApi.bulkFlag(accountId, { folder, uids: bulkUids, flag: '\\Seen', value: read }),
        read ? 'Oznaczono jako przeczytane.' : 'Oznaczono jako nieprzeczytane.',
      ).then(() => setSelected(new Set()))
    },
    [accountId, folder, bulkUids, wrap],
  )

  const bulkArchive = useCallback(() => {
    if (!accountId || bulkUids.length === 0) return
    const arch = findSpecialFolder(folders, '\\Archive')
    if (!arch) return setToast('Brak folderu Archiwum na tym koncie.')
    void wrap(
      () => mailApi.bulkMove(accountId, { folder, uids: bulkUids, dest: arch.path }),
      'Zarchiwizowano zaznaczone.',
    ).then(() => setSelected(new Set()))
  }, [accountId, folder, bulkUids, folders, wrap])

  const bulkSpam = useCallback(() => {
    if (!accountId || bulkUids.length === 0) return
    const junk = findSpecialFolder(folders, '\\Junk')
    if (!junk) return setToast('Brak folderu Spam na tym koncie.')
    void wrap(
      () => mailApi.bulkMove(accountId, { folder, uids: bulkUids, dest: junk.path }),
      'Przeniesiono zaznaczone do spamu.',
    ).then(() => setSelected(new Set()))
  }, [accountId, folder, bulkUids, folders, wrap])

  const bulkDelete = useCallback(() => {
    if (!accountId || bulkUids.length === 0) return
    if (!window.confirm(`Usunąć ${bulkUids.length} zaznaczonych wiadomości?`)) return
    void wrap(
      () => mailApi.bulkDelete(accountId, { folder, uids: bulkUids }),
      'Usunięto zaznaczone.',
    ).then(() => setSelected(new Set()))
  }, [accountId, folder, bulkUids, wrap])

  const toggleSelect = useCallback((uid: number, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(uid)
      else next.delete(uid)
      return next
    })
  }, [])

  const selectAll = useCallback(
    (checked: boolean) => {
      setSelected(checked ? new Set(messages.map((m) => m.uid)) : new Set())
    },
    [messages],
  )

  // ---------- edytor (reply/forward) ----------
  const openCompose = useCallback(
    (mode: 'reply' | 'replyAll' | 'forward') => {
      const msg = messageQ.data as MailMessage | undefined
      if (!msg || !activeAccount) return
      const built = buildComposeFromMessage(mode, msg, activeAccount.email)
      setComposeSeed({ mode, ...built })
    },
    [messageQ.data, activeAccount],
  )

  // ---------- render ----------
  if (accountsQ.isLoading) {
    return (
      <div className="mail-status" role="status">
        Wczytywanie modułu poczty…
      </div>
    )
  }

  if (accounts.length === 0) {
    return (
      <div className="placeholder">
        <div className="placeholder__icon" aria-hidden="true">
          <Icon name="mail" size={40} strokeWidth={1.5} />
        </div>
        <h2 className="placeholder__title">Poczta</h2>
        <p className="placeholder__text">
          Nie masz jeszcze skonfigurowanego konta pocztowego. Dodaj konto IMAP/SMTP, aby rozpocząć.
        </p>
        <button type="button" className="btn btn--primary" onClick={() => setAccountModal('new')}>
          ＋ Dodaj konto pocztowe
        </button>
        {accountModal && (
          <AccountModal
            account={accountModal === 'new' ? null : accountModal}
            onClose={() => setAccountModal(null)}
            onSaved={() => {
              setAccountModal(null)
              void accountsQ.refetch()
            }}
          />
        )}
      </div>
    )
  }

  return (
    <>
      <div className={'mail-root' + (activeUid ? ' mail-root--reading' : '')}>
        <Sidebar
          accounts={accounts}
          activeAccountId={accountId}
          onSelectAccount={handleSelectAccount}
          folders={folders}
          foldersLoading={foldersQ.isLoading}
          activeFolder={folder}
          onSelectFolder={(p) => setFolder(p)}
          onCompose={() => setComposeSeed({ mode: 'new' })}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenAccount={() => setAccountModal('new')}
        />

        <MessageList
          messages={messages}
          total={total}
          loading={messagesQ.isLoading}
          error={messagesQ.isError}
          activeUid={activeUid}
          search={search}
          onSearchChange={setSearch}
          onOpen={(uid) => setActiveUid(uid)}
          onToggleFlag={toggleFlag}
          hasNextPage={!!messagesQ.hasNextPage}
          isFetchingNextPage={messagesQ.isFetchingNextPage}
          onLoadMore={() => void messagesQ.fetchNextPage()}
          onRefresh={() => void messagesQ.refetch()}
          selected={selected}
          onToggleSelect={toggleSelect}
          onSelectAll={selectAll}
          onBulkRead={bulkRead}
          onBulkArchive={bulkArchive}
          onBulkSpam={bulkSpam}
          onBulkDelete={bulkDelete}
          folders={folders}
        />

        {accountId && (
          <ReadingPane
            accountId={accountId}
            folder={folder}
            message={(messageQ.data as MailMessage | undefined) ?? null}
            loading={!!activeUid && messageQ.isLoading}
            error={messageQ.isError}
            folders={folders}
            onReply={() => openCompose('reply')}
            onReplyAll={() => openCompose('replyAll')}
            onForward={() => openCompose('forward')}
            onArchive={() => activeUid && archiveOne(activeUid)}
            onSpam={() => activeUid && spamOne(activeUid)}
            onDelete={() => activeUid && removeMsg(activeUid)}
            onToggleFlag={(v) => activeUid && toggleFlag(activeUid, v)}
            onToggleSeen={(v) => activeUid && toggleSeen(activeUid, v)}
            onBack={() => setActiveUid(null)}
          />
        )}
      </div>

      {toast && (
        <div className="alert" role="status" aria-live="polite" style={{ position: 'fixed', bottom: 16, right: 16, zIndex: 60, background: 'var(--brand-green)', color: 'var(--accent-fg)' }}>
          {toast}
        </div>
      )}

      {composeSeed && activeAccount && (
        <Compose
          account={activeAccount}
          seed={composeSeed}
          onClose={() => setComposeSeed(null)}
          onSent={() => {
            setComposeSeed(null)
            setToast('Wiadomość wysłana.')
            invalidateMailbox()
          }}
        />
      )}

      {accountModal && (
        <AccountModal
          account={accountModal === 'new' ? null : accountModal}
          onClose={() => setAccountModal(null)}
          onSaved={() => {
            setAccountModal(null)
            void accountsQ.refetch()
            if (accountId) void foldersQ.refetch()
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          accounts={accounts}
          prefs={prefsQ.data ?? {}}
          onClose={() => setSettingsOpen(false)}
          onEditAccount={(a) => {
            setSettingsOpen(false)
            setAccountModal(a)
          }}
          onAddAccount={() => {
            setSettingsOpen(false)
            setAccountModal('new')
          }}
          onAccountsChanged={() => {
            void accountsQ.refetch()
          }}
          onSavePrefs={(p) => savePrefs.mutate(p)}
        />
      )}
    </>
  )
}
