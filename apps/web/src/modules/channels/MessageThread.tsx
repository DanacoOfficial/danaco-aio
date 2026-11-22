// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * MessageThread — kolumna 2 skrzynki zunifikowanej: nagłówek konwersacji (kanał +
 * temat/rozmówcy), wątek wiadomości (dymki in/out) i pole odpowiedzi.
 *
 * Wysyłka odpowiedzi:
 *  - email: wymaga accountRef = id konta pocztowego (EmailAccount.id),
 *  - whatsapp/messenger: wymaga konta kanału (Meta) — informujemy gdy brak.
 * accountRef wybieramy automatycznie z pierwszego konta dla kanału konwersacji;
 * gdy brak konta, blokujemy wysyłkę z czytelnym komunikatem (PL).
 *
 * Dostępność: dymki z aria-label kierunku, pole odpowiedzi z <label>, przycisk
 * wysyłki disabled przy braku konta/treści, błędy aria-live.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { errorMessage } from '../../lib/api'
import { useSendReply } from './hooks'
import type { ChannelAccountView, UnifiedConversation, UnifiedMessage } from './types'
import { addressLabel, channelGlyph, channelLabel, conversationTitle, fullTime } from './utils'
import { Icon } from '../../lib/Icon'

interface Props {
  conversation: UnifiedConversation | null
  messages: UnifiedMessage[]
  loading: boolean
  error: boolean
  /** Konta kanałów (komunikatory) tenanta — do ustalenia accountRef dla WhatsApp/Messenger. */
  channelAccounts: ChannelAccountView[]
  /** Konta pocztowe (id) — dla kanału email; przekazywane z góry (z modułu mail/prefs). */
  emailAccountRef: string | null
  onBack: () => void
  onManageAccounts: () => void
  onSent: () => void
}

export function MessageThread(props: Props) {
  const {
    conversation,
    messages,
    loading,
    error,
    channelAccounts,
    emailAccountRef,
    onBack,
    onManageAccounts,
    onSent,
  } = props

  const [reply, setReply] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const send = useSendReply(conversation?.id ?? null)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Reset pola przy zmianie konwersacji.
  useEffect(() => {
    setReply('')
    setLocalError(null)
  }, [conversation?.id])

  // Auto-scroll do najnowszej wiadomości po wczytaniu/zmianie wątku.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, conversation?.id])

  /** accountRef do wysyłki w kanale tej konwersacji. */
  const accountRef = useMemo<string | null>(() => {
    if (!conversation) return null
    if (conversation.channel === 'email') return emailAccountRef
    if (conversation.channel === 'whatsapp' || conversation.channel === 'messenger') {
      const acc = channelAccounts.find((a) => a.type === conversation.channel && a.hasToken)
      return acc?.id ?? null
    }
    return null
  }, [conversation, channelAccounts, emailAccountRef])

  if (!conversation) {
    return (
      <section className="ch-thread ch-thread--empty" aria-label="Wątek konwersacji">
        <p className="ch-empty">Wybierz konwersację z listy, aby zobaczyć wiadomości.</p>
      </section>
    )
  }

  const title = conversationTitle(conversation.subject, conversation.participants)
  const recipients = conversation.participants
  const canSendChannel =
    conversation.channel === 'email' ||
    conversation.channel === 'whatsapp' ||
    conversation.channel === 'messenger'
  const missingAccount = canSendChannel && !accountRef
  const sending = send.isPending

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLocalError(null)
    if (!accountRef) {
      setLocalError(
        conversation.channel === 'email'
          ? 'Brak skonfigurowanego konta pocztowego do wysyłki.'
          : 'Brak skonfigurowanego konta kanału. Dodaj konto w „Konta kanałów”.',
      )
      return
    }
    const text = reply.trim()
    if (!text) return
    const to = recipients.length > 0 ? recipients : [{ address: '' }]
    try {
      await send.mutateAsync({
        accountRef,
        to: to.filter((a) => a.address),
        subject: conversation.subject,
        bodyText: text,
      })
      setReply('')
      onSent()
    } catch (err) {
      setLocalError(errorMessage(err))
    }
  }

  return (
    <section className="ch-thread" aria-label={`Wątek: ${title}`}>
      <header className="ch-thread__head">
        <button type="button" className="btn btn--ghost ch-back" onClick={onBack}>
          ← Lista
        </button>
        <div className="ch-thread__titles">
          <h2 className="ch-thread__title">{title}</h2>
          <span className={`ch-badge ch-badge--${conversation.channel}`}>
            <span aria-hidden="true">{channelGlyph(conversation.channel)}</span>{' '}
            {channelLabel(conversation.channel)}
          </span>
        </div>
      </header>

      <div className="ch-thread__messages" ref={scrollRef}>
        {loading && messages.length === 0 ? (
          <p className="ch-status">Wczytywanie wiadomości…</p>
        ) : error ? (
          <p className="ch-status ch-status--error" role="alert">
            Nie udało się wczytać wiadomości.
          </p>
        ) : messages.length === 0 ? (
          <p className="ch-status">Brak wiadomości w tej konwersacji.</p>
        ) : (
          <ul className="ch-bubbles">
            {messages.map((m) => {
              const out = m.direction === 'out'
              return (
                <li
                  key={m.id}
                  className={`ch-bubble-row ${out ? 'ch-bubble-row--out' : 'ch-bubble-row--in'}`}
                >
                  <div
                    className={`ch-bubble ${out ? 'ch-bubble--out' : 'ch-bubble--in'}`}
                    aria-label={out ? 'Wiadomość wysłana' : 'Wiadomość odebrana'}
                  >
                    {!out && <div className="ch-bubble__from">{addressLabel(m.from)}</div>}
                    {m.subject && conversation.channel === 'email' && (
                      <div className="ch-bubble__subject">{m.subject}</div>
                    )}
                    <div className="ch-bubble__body">{m.bodyText || '(brak treści tekstowej)'}</div>
                    {m.attachments.length > 0 && (
                      <div className="ch-bubble__attachments">
                        <Icon name="paperclip" size={13} /> Załączniki: {m.attachments.map((a) => a.filename).join(', ')}
                      </div>
                    )}
                    <time className="ch-bubble__time" dateTime={m.sentAt}>
                      {fullTime(m.sentAt)}
                    </time>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <form className="ch-reply" onSubmit={onSubmit}>
        {missingAccount && (
          <p className="ch-reply__notice" role="status">
            {conversation.channel === 'email'
              ? 'Brak konta pocztowego do wysyłki odpowiedzi.'
              : 'Ten kanał wymaga poświadczeń Meta. '}
            {conversation.channel !== 'email' && (
              <button type="button" className="ch-link" onClick={onManageAccounts}>
                Skonfiguruj konto kanału
              </button>
            )}
          </p>
        )}
        <label htmlFor="ch-reply-text" className="ch-reply__label">
          Twoja odpowiedź
        </label>
        <textarea
          id="ch-reply-text"
          className="ch-reply__input"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder={
            canSendChannel ? 'Napisz odpowiedź…' : 'Wysyłka w tym kanale nie jest obsługiwana.'
          }
          disabled={!canSendChannel || sending}
          rows={3}
        />
        {localError && (
          <p className="ch-reply__error" role="alert">
            {localError}
          </p>
        )}
        <div className="ch-reply__actions">
          <button
            type="submit"
            className="btn btn--primary"
            disabled={!canSendChannel || missingAccount || sending || !reply.trim()}
          >
            {sending ? 'Wysyłanie…' : 'Wyślij odpowiedź'}
          </button>
        </div>
      </form>
    </section>
  )
}
