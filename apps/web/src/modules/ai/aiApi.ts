// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Warstwa dostępu do API AI (/api/ai/*). Cienki klient src/lib/api.ts
 * (credentials include, typowane błędy ApiClientError). Każde wywołanie
 * przyjmuje opcjonalny AbortSignal (anulowanie zapytań w locie).
 *
 * Trasy backendu (AiController):
 *   GET  /api/ai/ping        -> diagnostyka (configured)
 *   POST /api/ai/summarize   -> { summary }
 *   POST /api/ai/draft       -> { draft }
 *   POST /api/ai/triage      -> { result }
 *   POST /api/ai/translate   -> { text, detectedSourceLang?, engine }
 *
 * Brak konfiguracji AI -> 503 z kodem 'ai_not_configured' (obsługa w UI).
 */
import { api } from '../../lib/api'
import type {
  AiPing,
  DraftResult,
  SummarizeResult,
  TranslatePayload,
  TranslateResult,
  TriageResult,
} from './types'

export const aiApi = {
  ping: (signal?: AbortSignal) => api.get<AiPing>('/ai/ping', signal),

  summarize: (text: string, signal?: AbortSignal) =>
    api.post<SummarizeResult>('/ai/summarize', { text }, signal),

  draft: (context: string, instruction: string, signal?: AbortSignal) =>
    api.post<DraftResult>('/ai/draft', { context, instruction }, signal),

  triage: (text: string, signal?: AbortSignal) =>
    api.post<TriageResult>('/ai/triage', { text }, signal),

  translate: (payload: TranslatePayload, signal?: AbortSignal) =>
    api.post<TranslateResult>('/ai/translate', payload, signal),
}
