// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * AssistantPanel — panel asystenta AI z trzema akcjami:
 *   - Podsumuj (summarize): streszczenie wklejonego wątku,
 *   - Odpowiedz (draft): propozycja odpowiedzi wg instrukcji,
 *   - Triage: klasyfikacja/priorytetyzacja wiadomości.
 *
 * Czytelna obsługa 503 'ai_not_configured' (komunikat zamiast surowego błędu).
 * Wszystkie pola sterowane, akcje za przyciskami; wynik kopiowalny.
 */
import { useState } from 'react'
import { errorMessage } from '../../lib/api'
import { isAiNotConfigured, useDraft, useSummarize, useTriage } from './hooks'
import type { AssistantAction } from './types'

const ACTIONS: { id: AssistantAction; label: string; hint: string }[] = [
  {
    id: 'summarize',
    label: 'Podsumuj',
    hint: 'Wklej wątek lub dłuższy tekst — asystent przygotuje zwięzłe streszczenie.',
  },
  {
    id: 'draft',
    label: 'Odpowiedz',
    hint: 'Wklej kontekst i opisz, jaką odpowiedź przygotować.',
  },
  {
    id: 'triage',
    label: 'Triage',
    hint: 'Wklej wiadomość — asystent oceni priorytet i zaproponuje działanie.',
  },
]

interface AssistantPanelProps {
  /** Czy moduł AI jest skonfigurowany (z diagnostyki). Gdy false — blokujemy akcje. */
  configured: boolean
}

export function AssistantPanel({ configured }: AssistantPanelProps) {
  const [action, setAction] = useState<AssistantAction>('summarize')
  const [text, setText] = useState('')
  const [instruction, setInstruction] = useState('')
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const summarize = useSummarize()
  const draft = useDraft()
  const triage = useTriage()

  const busy = summarize.isPending || draft.isPending || triage.isPending
  const activeMeta = ACTIONS.find((a) => a.id === action)!

  function selectAction(next: AssistantAction) {
    setAction(next)
    setResult(null)
    setError(null)
    setCopied(false)
  }

  async function run() {
    setError(null)
    setResult(null)
    setCopied(false)
    if (!text.trim()) {
      setError('Wklej tekst do przetworzenia.')
      return
    }
    if (action === 'draft' && !instruction.trim()) {
      setError('Opisz, jaką odpowiedź ma przygotować asystent.')
      return
    }
    try {
      let out: string
      if (action === 'summarize') {
        out = await summarize.mutateAsync(text)
      } else if (action === 'draft') {
        out = await draft.mutateAsync({ context: text, instruction })
      } else {
        out = await triage.mutateAsync(text)
      }
      setResult(out)
    } catch (e) {
      setError(
        isAiNotConfigured(e)
          ? 'Asystent AI nie jest skonfigurowany. Skontaktuj się z administratorem przestrzeni.'
          : errorMessage(e),
      )
    }
  }

  async function copyResult() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Nie udało się skopiować do schowka.')
    }
  }

  return (
    <section className="ai-panel" aria-labelledby="ai-assistant-heading">
      <h2 id="ai-assistant-heading" className="sr-only">
        Asystent AI
      </h2>

      <div className="ai-tabs" role="tablist" aria-label="Akcje asystenta">
        {ACTIONS.map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            id={`ai-tab-${a.id}`}
            aria-selected={action === a.id}
            aria-controls="ai-assistant-region"
            className="ai-tab"
            onClick={() => selectAction(a.id)}
          >
            {a.label}
          </button>
        ))}
      </div>

      <div
        id="ai-assistant-region"
        role="tabpanel"
        aria-labelledby={`ai-tab-${action}`}
        className="ai-row"
        style={{ flexDirection: 'column', alignItems: 'stretch' }}
      >
        <p className="ai-hint">{activeMeta.hint}</p>

        {!configured && (
          <div className="alert alert--error" role="status">
            Asystent AI nie jest jeszcze skonfigurowany w tej przestrzeni. Funkcje są niedostępne.
          </div>
        )}

        <label htmlFor="ai-input" className="sr-only">
          Tekst wejściowy
        </label>
        <textarea
          id="ai-input"
          className="ai-textarea"
          placeholder="Wklej tutaj treść…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={!configured || busy}
        />

        {action === 'draft' && (
          <>
            <label htmlFor="ai-instruction" className="sr-only">
              Instrukcja odpowiedzi
            </label>
            <input
              id="ai-instruction"
              className="input"
              placeholder="Np. Odpowiedz uprzejmie i potwierdź termin spotkania."
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              disabled={!configured || busy}
            />
          </>
        )}

        {error && (
          <div className="alert alert--error" role="alert">
            {error}
          </div>
        )}

        <div className="ai-row ai-row--end">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void run()}
            disabled={!configured || busy}
          >
            {busy ? (
              <>
                <span className="ai-spinner" aria-hidden="true" /> Przetwarzanie…
              </>
            ) : (
              activeMeta.label
            )}
          </button>
        </div>

        {result !== null && (
          <div aria-live="polite">
            <div className="ai-result__head">
              <span className="ai-result__label">Wynik</span>
              <button type="button" className="btn btn--ghost" onClick={() => void copyResult()}>
                {copied ? 'Skopiowano' : 'Kopiuj'}
              </button>
            </div>
            <p className="ai-result">{result}</p>
          </div>
        )}
      </div>
    </section>
  )
}
