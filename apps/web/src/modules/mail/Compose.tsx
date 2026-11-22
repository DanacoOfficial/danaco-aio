// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Edytor wiadomości (modal). Obsługuje tryby: nowa / odpowiedz / odpowiedz
 * wszystkim / przekaż. Treść edytowana w contentEditable (prosty WYSIWYG:
 * pogrubienie/kursywa/lista). OCHRONA WERSJI ROBOCZEJ:
 *  - autozapis szkicu (debounce) do /api/mail/:id/draft, gdy treść się zmienia,
 *  - ostrzeżenie przy zamknięciu z niezapisanymi zmianami (potwierdzenie),
 *  - blokada zamknięcia karty (beforeunload) gdy są niezapisane zmiany.
 * Dostępność: modal z rolą dialog, aria-modal, fokus na pierwsze pole, Esc.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComposeSeed, MailAccount, SendPayload } from './types'
import { mailApi } from './mailApi'
import { errorMessage } from '../../lib/api'
import { isEmail, parseAddressList } from './utils'
import { Icon } from '../../lib/Icon'

interface ComposeProps {
  account: MailAccount
  seed: ComposeSeed
  onClose: () => void
  onSent: () => void
}

const DRAFT_DEBOUNCE_MS = 4000

export function Compose({ account, seed, onClose, onSent }: ComposeProps) {
  const [to, setTo] = useState((seed.to ?? []).join(', '))
  const [cc, setCc] = useState((seed.cc ?? []).join(', '))
  const [bcc, setBcc] = useState('')
  const [showCc, setShowCc] = useState((seed.cc ?? []).length > 0)
  const [subject, setSubject] = useState(seed.subject ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scheduleAt, setScheduleAt] = useState('')
  const [showSchedule, setShowSchedule] = useState(false)
  const [draftState, setDraftState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const editorRef = useRef<HTMLDivElement | null>(null)
  const dirtyRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Inicjalizacja treści edytora (raz).
  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = seed.bodyHtml ?? ''
    // fokus na pole "Do" gdy puste, inaczej na edytor.
    const first = document.getElementById('mail-compose-to') as HTMLInputElement | null
    if (seed.to && seed.to.length > 0) editorRef.current?.focus()
    else first?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const markDirty = useCallback(() => {
    dirtyRef.current = true
  }, [])

  // Ostrzeżenie przy zamknięciu karty z niezapisanymi zmianami.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [])

  const collectPayload = useCallback((): SendPayload => {
    return {
      to: parseAddressList(to),
      cc: showCc ? parseAddressList(cc) : undefined,
      bcc: showCc ? parseAddressList(bcc) : undefined,
      subject,
      html: editorRef.current?.innerHTML ?? '',
      replyTo: account.replyTo || undefined,
      inReplyTo: seed.inReplyTo,
      references: seed.references,
    }
  }, [to, cc, bcc, showCc, subject, account.replyTo, seed.inReplyTo, seed.references])

  // Autozapis szkicu (debounce). Wywoływany po każdej zmianie pól/treści.
  const scheduleDraftSave = useCallback(() => {
    markDirty()
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(async () => {
      const payload = collectPayload()
      // nie zapisuj zupełnie pustego szkicu
      const empty =
        payload.to.length === 0 && !payload.subject && !(payload.html && payload.html.trim())
      if (empty) return
      setDraftState('saving')
      try {
        await mailApi.draft(account.id, payload)
        dirtyRef.current = false
        setDraftState('saved')
      } catch {
        setDraftState('error')
      }
    }, DRAFT_DEBOUNCE_MS)
  }, [account.id, collectPayload, markDirty])

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [])

  const handleClose = useCallback(() => {
    if (dirtyRef.current) {
      const ok = window.confirm(
        'Masz niezapisane zmiany w wiadomości. Czy na pewno chcesz zamknąć edytor? (Szkic może nie zostać zapisany.)',
      )
      if (!ok) return
    }
    onClose()
  }, [onClose])

  // Esc zamyka (z ochroną wersji roboczej).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleClose])

  async function handleSaveDraft() {
    setBusy(true)
    setError(null)
    try {
      await mailApi.draft(account.id, collectPayload())
      dirtyRef.current = false
      setDraftState('saved')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  /** Walidacja odbiorców wspólna dla wysyłki natychmiastowej i zaplanowanej. */
  function validateRecipients(): boolean {
    setError(null)
    const recipients = parseAddressList(to)
    if (recipients.length === 0) {
      setError('Podaj co najmniej jednego odbiorcę.')
      return false
    }
    const bad = [...recipients, ...(showCc ? parseAddressList(cc) : []), ...(showCc ? parseAddressList(bcc) : [])].filter(
      (a) => !isEmail(a),
    )
    if (bad.length > 0) {
      setError(`Nieprawidłowy adres e-mail: ${bad[0]}`)
      return false
    }
    return true
  }

  async function handleSend() {
    if (!validateRecipients()) return
    setBusy(true)
    try {
      await mailApi.send(account.id, collectPayload())
      dirtyRef.current = false
      onSent()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  async function handleSchedule() {
    if (!validateRecipients()) return
    const at = new Date(scheduleAt)
    if (!scheduleAt || Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) {
      setError('Wybierz przyszły termin wysyłki.')
      return
    }
    setBusy(true)
    try {
      await mailApi.schedule(account.id, at.toISOString(), collectPayload())
      dirtyRef.current = false
      onSent()
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  function exec(cmd: string) {
    document.execCommand(cmd, false)
    editorRef.current?.focus()
    scheduleDraftSave()
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
    >
      <div
        className="modal mail-compose"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mail-compose-title"
      >
        <h2 className="modal__title" id="mail-compose-title">
          {seed.mode === 'forward' ? 'Przekaż wiadomość' : seed.mode === 'new' ? 'Nowa wiadomość' : 'Odpowiedz'}
        </h2>

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className="mail-compose__body">
          <div className="field">
            <label htmlFor="mail-compose-from">Od</label>
            <input
              id="mail-compose-from"
              className="input"
              value={`${account.fromName ? account.fromName + ' ' : ''}<${account.email}>`}
              readOnly
            />
          </div>

          <div className="field">
            <label htmlFor="mail-compose-to">Do</label>
            <input
              id="mail-compose-to"
              className="input"
              value={to}
              placeholder="adres@domena.pl, …"
              onChange={(e) => {
                setTo(e.target.value)
                scheduleDraftSave()
              }}
            />
          </div>

          {!showCc && (
            <button type="button" className="btn btn--ghost" onClick={() => setShowCc(true)}>
              + DW / UDW
            </button>
          )}
          {showCc && (
            <>
              <div className="field">
                <label htmlFor="mail-compose-cc">DW (do wiadomości)</label>
                <input
                  id="mail-compose-cc"
                  className="input"
                  value={cc}
                  onChange={(e) => {
                    setCc(e.target.value)
                    scheduleDraftSave()
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="mail-compose-bcc">UDW (ukryte do wiadomości)</label>
                <input
                  id="mail-compose-bcc"
                  className="input"
                  value={bcc}
                  onChange={(e) => {
                    setBcc(e.target.value)
                    scheduleDraftSave()
                  }}
                />
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="mail-compose-subject">Temat</label>
            <input
              id="mail-compose-subject"
              className="input"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value)
                scheduleDraftSave()
              }}
            />
          </div>

          <div className="field">
            <label htmlFor="mail-compose-editor">Treść</label>
            <div className="mail-compose__toolbar" role="toolbar" aria-label="Formatowanie">
              <button type="button" className="mail-compose__fmt" onClick={() => exec('bold')} aria-label="Pogrubienie">
                <strong>B</strong>
              </button>
              <button type="button" className="mail-compose__fmt" onClick={() => exec('italic')} aria-label="Kursywa">
                <em>I</em>
              </button>
              <button
                type="button"
                className="mail-compose__fmt"
                onClick={() => exec('insertUnorderedList')}
                aria-label="Lista punktowana"
              >
                • —
              </button>
            </div>
            <div
              id="mail-compose-editor"
              ref={editorRef}
              className="mail-compose__editor"
              contentEditable
              role="textbox"
              aria-multiline="true"
              aria-label="Treść wiadomości"
              onInput={scheduleDraftSave}
              suppressContentEditableWarning
            />
          </div>
        </div>

        <div className="modal__actions">
          <span className="mail-compose__draftstate" aria-live="polite">
            {draftState === 'saving' && 'Zapisywanie szkicu…'}
            {draftState === 'saved' && 'Szkic zapisany'}
            {draftState === 'error' && 'Nie udało się zapisać szkicu'}
          </span>
          <button type="button" className="btn btn--ghost" onClick={handleClose} disabled={busy}>
            Anuluj
          </button>
          <button type="button" className="btn btn--ghost" onClick={handleSaveDraft} disabled={busy}>
            Zapisz szkic
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setShowSchedule((v) => !v)}
            disabled={busy}
            aria-expanded={showSchedule}
            title="Zaplanuj wysyłkę"
          >
            <Icon name="clock" size={15} /> Zaplanuj
          </button>
          {showSchedule ? (
            <>
              <input
                type="datetime-local"
                className="input mail-compose__schedule"
                value={scheduleAt}
                onChange={(e) => setScheduleAt(e.target.value)}
                aria-label="Termin wysyłki"
              />
              <button type="button" className="btn btn--gold" onClick={handleSchedule} disabled={busy || !scheduleAt}>
                {busy ? 'Planowanie…' : 'Zaplanuj wysyłkę'}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" onClick={handleSend} disabled={busy}>
              {busy ? 'Wysyłanie…' : 'Wyślij'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
