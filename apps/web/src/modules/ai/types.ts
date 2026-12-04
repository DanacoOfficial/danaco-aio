// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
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
