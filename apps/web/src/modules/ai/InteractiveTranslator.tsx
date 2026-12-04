// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * InteractiveTranslator — tłumacz interaktywny działający w całej powłoce.
 *
 * Działanie:
 *   1. Nasłuchuje zaznaczenia tekstu (window.getSelection) na stronie.
 *   2. Po zaznaczeniu pokazuje mały przycisk-wyzwalacz nad zaznaczeniem.
 *   3. Klik wyzwalacza LUB skrót klawiszowy (Ctrl/Cmd + Shift + T) tłumaczy
 *      zaznaczony tekst (POST /api/ai/translate) i pokazuje dymek z wynikiem.
 *   4. Język docelowy można zmienić w dymku (domyślnie polski).
 *
 * Obsługa 503 'ai_not_configured' — czytelny komunikat w dymku.
 * Komponent renderuje się globalnie (montowany przez powłokę), więc sam
 * pomija własne UI przy wykrywaniu zaznaczenia (data-ai-translator).
 *
 * A11y: wyzwalacz i dymek to elementy fokusowalne; dymek ma role="dialog",
 * zamykany Escapem i kliknięciem poza nim.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../../lib/api'
import { isAiNotConfigured, useTranslate } from './hooks'
import type { TranslateResult } from './types'
import { Icon } from '../../lib/Icon'

/** Języki docelowe oferowane w dymku (ISO 639-1). */
const TARGET_LANGS: { code: string; label: string }[] = [
  { code: 'PL', label: 'polski' },
  { code: 'EN', label: 'angielski' },
  { code: 'DE', label: 'niemiecki' },
  { code: 'FR', label: 'francuski' },
  { code: 'ES', label: 'hiszpański' },
  { code: 'UK', label: 'ukraiński' },
]

const MAX_SELECTION = 5000

interface Anchor {
  x: number
  y: number
}

interface TranslatorProps {
  /** Czy AI jest skonfigurowane — gdy false, dymek od razu informuje o braku. */
  configured?: boolean
}

export function InteractiveTranslator({ configured = true }: TranslatorProps) {
  const [selection, setSelection] = useState<string>('')
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const [open, setOpen] = useState(false)
  const [targetLang, setTargetLang] = useState('PL')
  const [result, setResult] = useState<TranslateResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const bubbleRef = useRef<HTMLDivElement | null>(null)
  const translate = useTranslate()

  /** Odczyt bieżącego zaznaczenia z pominięciem własnego UI tłumacza. */
  const readSelection = useCallback((): { text: string; anchor: Anchor } | null => {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null
    const text = sel.toString().trim()
    if (!text || text.length > MAX_SELECTION) return null

    // Pomijamy zaznaczenia wewnątrz własnego UI (dymek/wyzwalacz).
    const node = sel.anchorNode
    const el = node instanceof Element ? node : node?.parentElement
    if (el && el.closest('[data-ai-translator]')) return null

    const rect = sel.getRangeAt(0).getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return null
    return {
      text,
      anchor: { x: rect.left + rect.width / 2, y: rect.top },
    }
  }, [])

  // Nasłuch zmian zaznaczenia — pokazuje/ukrywa wyzwalacz.
  useEffect(() => {
    function onSelectionChange() {
      if (open) return // gdy dymek otwarty, nie przeskakujemy wyzwalaczem
      const found = readSelection()
      if (found) {
        setSelection(found.text)
        setAnchor(found.anchor)
      } else {
        setAnchor(null)
        setSelection('')
      }
    }
    document.addEventListener('selectionchange', onSelectionChange)
    return () => document.removeEventListener('selectionchange', onSelectionChange)
  }, [open, readSelection])

  const runTranslate = useCallback(
    async (text: string, lang: string) => {
      setError(null)
      setResult(null)
      setOpen(true)
      try {
        const res = await translate.mutateAsync({ text, targetLang: lang })
        setResult(res)
      } catch (e) {
        setError(
          isAiNotConfigured(e)
            ? 'Tłumacz AI nie jest skonfigurowany w tej przestrzeni.'
            : errorMessage(e),
        )
      }
    },
    [translate],
  )

  // Skrót klawiszowy: Ctrl/Cmd + Shift + T tłumaczy bieżące zaznaczenie.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'T' || e.key === 't')) {
        const found = readSelection() ?? (selection ? { text: selection, anchor } : null)
        if (found && found.text) {
          e.preventDefault()
          if (found.anchor) setAnchor(found.anchor)
          setSelection(found.text)
          void runTranslate(found.text, targetLang)
        }
      }
      if (e.key === 'Escape' && open) {
        closeBubble()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selection, anchor, targetLang, readSelection, runTranslate])

  // Zamknięcie dymka kliknięciem poza nim.
  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      const t = e.target as Node
      if (bubbleRef.current && !bubbleRef.current.contains(t)) {
        closeBubble()
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  function closeBubble() {
    setOpen(false)
    setResult(null)
    setError(null)
    setAnchor(null)
    setSelection('')
  }

  function onTriggerClick() {
    if (!selection) return
    if (!configured) {
      setOpen(true)
      setError('Tłumacz AI nie jest skonfigurowany w tej przestrzeni.')
      return
    }
    void runTranslate(selection, targetLang)
  }

  function onChangeLang(lang: string) {
    setTargetLang(lang)
    if (selection && configured) void runTranslate(selection, lang)
  }

  const showTrigger = !!anchor && !!selection && !open
  const busy = translate.isPending

  return (
    <>
      {showTrigger && (
        <button
          type="button"
          data-ai-translator
          className="ai-translate-trigger"
          style={{ left: anchor!.x, top: Math.max(8, anchor!.y - 44) }}
          onMouseDown={(e) => e.preventDefault() /* nie gub zaznaczenia */}
          onClick={onTriggerClick}
          aria-label="Przetłumacz zaznaczony tekst"
        >
          <Icon name="globe" size={15} /> Przetłumacz
        </button>
      )}

      {open && anchor && (
        <div
          ref={bubbleRef}
          data-ai-translator
          className="ai-translate-bubble"
          role="dialog"
          aria-label="Tłumaczenie zaznaczonego tekstu"
          aria-modal="false"
          style={{ left: anchor.x, top: Math.min(window.innerHeight - 16, anchor.y + 16) }}
        >
          <div className="ai-translate-bubble__head">
            <h3 className="ai-translate-bubble__title">Tłumaczenie</h3>
            <button
              type="button"
              className="ai-translate-bubble__close"
              onClick={closeBubble}
              aria-label="Zamknij tłumaczenie"
            >
              ×
            </button>
          </div>

          {busy && (
            <p className="ai-translate-bubble__text" aria-live="polite">
              <span className="ai-spinner" aria-hidden="true" /> Tłumaczę…
            </p>
          )}

          {!busy && error && (
            <p className="ai-translate-bubble__error" role="alert">
              {error}
            </p>
          )}

          {!busy && !error && result && (
            <>
              <p className="ai-translate-bubble__text" aria-live="polite">
                {result.text}
              </p>
              <p className="ai-translate-bubble__meta">
                Silnik: {engineLabel(result.engine)}
                {result.detectedSourceLang ? ` · wykryto: ${result.detectedSourceLang}` : ''}
              </p>
            </>
          )}

          <div className="ai-translate-bubble__controls">
            <label htmlFor="ai-translate-lang" className="sr-only">
              Język docelowy
            </label>
            <select
              id="ai-translate-lang"
              className="ai-lang-select"
              value={targetLang}
              onChange={(e) => onChangeLang(e.target.value)}
              disabled={busy}
            >
              {TARGET_LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </>
  )
}

function engineLabel(engine: TranslateResult['engine']): string {
  switch (engine) {
    case 'deepl':
      return 'DeepL'
    case 'claude':
      return 'Claude'
    case 'cache':
      return 'pamięć podręczna'
    default:
      return engine
  }
}
