// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Panel czytania wiadomości. HTML maila renderujemy w IFRAME z atrybutem
 * sandbox BEZ allow-scripts (ochrona przed wykonaniem skryptów z maila).
 * Treść ładujemy przez srcdoc z bazową regułą stylu i blokadą zewnętrznych
 * obrazów do czasu akceptacji (prywatność — śledzące piksele).
 * Akcje: odpowiedz / odpowiedz wszystkim / przekaż / archiwizuj / spam / usuń /
 * flaga / oznacz jako (nie)przeczytane.
 */
import { useMemo, useState } from 'react'
import type { MailMessage, MailFolder } from './types'
import { addrLabel, formatBytes, formatMailDateFull } from './utils'
import { mailApi } from './mailApi'
import { Icon } from '../../lib/Icon'

interface ReadingPaneProps {
  accountId: string
  folder: string
  message: MailMessage | null
  loading: boolean
  error: boolean
  folders: MailFolder[]
  onReply: () => void
  onReplyAll: () => void
  onForward: () => void
  onArchive: () => void
  onSpam: () => void
  onDelete: () => void
  onToggleFlag: (value: boolean) => void
  onToggleSeen: (seen: boolean) => void
  onBack: () => void
}

/** Buduje dokument srcdoc dla iframe (sandbox). Opcjonalnie blokuje obrazy zewnętrzne. */
function buildSrcDoc(html: string, blockRemote: boolean): string {
  const csp = blockRemote
    ? `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid:; style-src 'unsafe-inline'; font-src data:;">`
    : `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: cid: https: http:; style-src 'unsafe-inline'; font-src data: https:;">`
  return `<!doctype html><html><head><meta charset="utf-8">${csp}
<style>
  html,body{margin:0;padding:14px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#14241a;background:#fff;font-size:15px;line-height:1.5;word-wrap:break-word;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}
  a{color:#0084b2}
  blockquote{border-left:3px solid #fdd000;margin:0;padding-left:12px;color:#4b5b50}
  table{max-width:100%}
</style></head><body>${html}</body></html>`
}

export function ReadingPane(props: ReadingPaneProps) {
  const {
    accountId,
    folder,
    message,
    loading,
    error,
    onReply,
    onReplyAll,
    onForward,
    onArchive,
    onSpam,
    onDelete,
    onToggleFlag,
    onToggleSeen,
    onBack,
  } = props

  // Domyślnie blokujemy zdalne obrazy (śledzące piksele); użytkownik może odblokować.
  const [showRemote, setShowRemote] = useState(false)

  const flagged = useMemo(() => message?.flags.includes('\\Flagged') ?? false, [message])
  const seen = useMemo(() => message?.flags.includes('\\Seen') ?? false, [message])

  const srcDoc = useMemo(() => {
    if (!message?.html) return null
    return buildSrcDoc(message.html, !showRemote)
  }, [message, showRemote])

  if (error) {
    return (
      <section className="mail-reading" aria-label="Treść wiadomości">
        <p className="mail-status mail-status--error" role="alert">
          Nie udało się wczytać wiadomości.
        </p>
      </section>
    )
  }

  if (loading) {
    return (
      <section className="mail-reading" aria-label="Treść wiadomości">
        <p className="mail-status" role="status">
          Wczytywanie wiadomości…
        </p>
      </section>
    )
  }

  if (!message) {
    return (
      <section className="mail-reading" aria-label="Treść wiadomości">
        <div className="mail-reading__empty">
          Wybierz wiadomość z listy, aby ją wyświetlić.
        </div>
      </section>
    )
  }

  return (
    <section className="mail-reading" aria-label="Treść wiadomości">
      <div className="mail-reading__head">
        <button type="button" className="btn btn--ghost mail-reading__back" onClick={onBack}>
          ‹ Wróć do listy
        </button>
        <h2 className="mail-reading__subject">{message.subject}</h2>
        <p className="mail-reading__addr">
          <strong>Od:</strong> {message.from.map(addrLabel).join(', ') || '(nieznany)'}
        </p>
        <p className="mail-reading__addr">
          <strong>Do:</strong> {message.to.map(addrLabel).join(', ') || '—'}
        </p>
        {message.cc.length > 0 && (
          <p className="mail-reading__addr">
            <strong>DW:</strong> {message.cc.map(addrLabel).join(', ')}
          </p>
        )}
        <p className="mail-reading__addr">{formatMailDateFull(message.date)}</p>
      </div>

      <div className="mail-actions">
        <button type="button" className="btn btn--primary" onClick={onReply}>
          <Icon name="reply" size={15} /> Odpowiedz
        </button>
        <button type="button" className="btn btn--ghost" onClick={onReplyAll}>
          <Icon name="reply-all" size={15} /> Wszystkim
        </button>
        <button type="button" className="btn btn--ghost" onClick={onForward}>
          <Icon name="forward" size={15} /> Przekaż
        </button>
        <button type="button" className="btn btn--ghost" onClick={onArchive}>
          <Icon name="archive" size={15} /> Archiwizuj
        </button>
        <button type="button" className="btn btn--ghost" onClick={onSpam}>
          <Icon name="alert" size={15} /> Spam
        </button>
        <button type="button" className="btn btn--ghost" onClick={onDelete}>
          <Icon name="trash" size={15} /> Usuń
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          aria-pressed={flagged}
          onClick={() => onToggleFlag(!flagged)}
        >
          <Icon name="star" size={15} filled={flagged} /> Flaga
        </button>
        <button type="button" className="btn btn--ghost" onClick={() => onToggleSeen(!seen)}>
          {seen ? 'Oznacz jako nieprzeczytane' : 'Oznacz jako przeczytane'}
        </button>
      </div>

      {message.html && !showRemote && (
        <div className="mail-bulkbar">
          <span className="mail-bulkbar__count">
            Zablokowano zewnętrzne obrazy (ochrona prywatności).
          </span>
          <button type="button" className="btn btn--ghost" onClick={() => setShowRemote(true)}>
            Pokaż obrazy
          </button>
        </div>
      )}

      <div className="mail-reading__body">
        {srcDoc ? (
          <iframe
            className="mail-reading__iframe"
            title="Treść wiadomości"
            sandbox=""
            srcDoc={srcDoc}
          />
        ) : (
          <pre className="mail-reading__text">{message.text || '(Pusta treść wiadomości.)'}</pre>
        )}
      </div>

      {message.attachments.length > 0 && (
        <div className="mail-attachments">
          <p className="mail-attachments__title">Załączniki ({message.attachments.length})</p>
          {message.attachments
            .filter((a) => !a.inline || !a.cid)
            .map((a) => (
              <a
                key={a.index}
                className="mail-attachment"
                href={mailApi.attachmentUrl(accountId, folder, message.uid, a.index)}
                target="_blank"
                rel="noopener noreferrer"
                download={a.filename}
              >
                <Icon name="paperclip" size={14} /> {a.filename}
                <span style={{ color: 'var(--fg-muted)' }}>({formatBytes(a.size)})</span>
              </a>
            ))}
        </div>
      )}
    </section>
  )
}
