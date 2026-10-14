/**
 * Typy modułu AI (panel asystenta + tłumacz interaktywny).
 * Kształty zgodne z AiController na backendzie (/api/ai/*).
 */

/** Diagnostyka modułu (czy klucz AI skonfigurowany). */
export interface AiPing {
  module: 'ai'
  ok: boolean
  configured: boolean
  models: string[]
}

export interface SummarizeResult {
  summary: string
}

export interface DraftResult {
  draft: string
}

export interface TriageResult {
  result: string
}

/** Wynik tłumaczenia (DeepL / Claude / cache). */
export interface TranslateResult {
  text: string
  detectedSourceLang?: string
  engine: 'deepl' | 'claude' | 'cache'
}

export interface TranslatePayload {
  text: string
  targetLang: string
  sourceLang?: string
}

/** Akcje asystenta dostępne w panelu. */
export type AssistantAction = 'summarize' | 'draft' | 'triage'
