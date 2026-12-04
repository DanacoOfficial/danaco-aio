// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ChannelsApp — główny widok Skrzynki zunifikowanej (kanały). Układ 2-kolumnowy:
 * lista konwersacji wszystkich kanałów (z badge kanału + filtr) oraz wątek wybranej
 * konwersacji z polem odpowiedzi. Zarządzanie kontami kanałów w modalu (Meta).
 *
 * Dane przez React Query (AbortController). Stan widoku lokalny: filtr kanału,
 * wybrana konwersacja, wyszukiwanie w wątku, otwarcie modalu kont.
 *
 * Spina komponenty modułu — tylko pliki w apps/web/src/modules/channels/.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import './channels.css'
import { api } from '../../lib/api'
import { ConversationList } from './ConversationList'
import { MessageThread } from './MessageThread'
import { AccountsModal } from './AccountsModal'
import { useAccounts, useConversations, useMessages } from './hooks'
import type { ChannelType } from './types'

/**
 * Domyślne konto pocztowe (id) do wysyłki odpowiedzi e-mail. Czytamy lekko z
 * /api/mail/accounts (własne zapytanie modułu — nie wiążemy się z modułem mail).
 * Bierzemy pierwsze konto; brak konta = brak wysyłki e-mail (MessageThread informuje).
 */
function useEmailAccountRef() {
  return useQuery({
    queryKey: ['channels', 'email-account-ref'],
    queryFn: ({ signal }) =>
      api
        .get<{ accounts: { id: string }[] }>('/mail/accounts', signal)
        .then((r) => r.accounts[0]?.id ?? null)
        .catch(() => null),
    staleTime: 60_000,
  })
}

export function ChannelsApp() {
  const [filter, setFilter] = useState<ChannelType | ''>('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [accountsOpen, setAccountsOpen] = useState(false)

  const conversationsQ = useConversations(filter)
  const conversations = useMemo(() => conversationsQ.data ?? [], [conversationsQ.data])

  const messagesQ = useMessages(activeId, '')
  const messages = messagesQ.data?.messages ?? []

  const accountsQ = useAccounts('')
  const channelAccounts = accountsQ.data ?? []

  const emailRefQ = useEmailAccountRef()
  const emailAccountRef = emailRefQ.data ?? null

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  )

  // Jeśli wybrana konwersacja zniknęła z listy (zmiana filtra), wyczyść zaznaczenie.
  useEffect(() => {
    if (activeId && !conversationsQ.isLoading && !conversations.some((c) => c.id === activeId)) {
      setActiveId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, conversationsQ.isLoading])

  return (
    <>
      <div className={'ch-root' + (activeId ? ' ch-root--reading' : '')}>
        <ConversationList
          conversations={conversations}
          loading={conversationsQ.isLoading}
          error={conversationsQ.isError}
          activeFilter={filter}
          onFilterChange={(f) => setFilter(f)}
          activeId={activeId}
          onOpen={setActiveId}
          onManageAccounts={() => setAccountsOpen(true)}
        />

        <MessageThread
          conversation={activeConversation}
          messages={messages}
          loading={!!activeId && messagesQ.isLoading}
          error={!!activeId && messagesQ.isError}
          channelAccounts={channelAccounts}
          emailAccountRef={emailAccountRef}
          onBack={() => setActiveId(null)}
          onManageAccounts={() => setAccountsOpen(true)}
          onSent={() => void messagesQ.refetch()}
        />
      </div>

      {accountsOpen && <AccountsModal onClose={() => setAccountsOpen(false)} />}
    </>
  )
}
