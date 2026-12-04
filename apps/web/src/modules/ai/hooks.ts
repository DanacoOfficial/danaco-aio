// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Hooki React Query dla modułu AI.
 * - aiKeys: spójne klucze zapytań,
 * - useAiStatus: diagnostyka (czy AI skonfigurowane) — do czytelnej obsługi 503,
 * - mutacje asystenta (summarize/draft/triage) i tłumaczenia.
 *
 * Rozpoznanie braku konfiguracji: ApiClientError.code === 'ai_not_configured'
 * (backend zwraca 503 z tym kodem). Pomocnik isAiNotConfigured() dla UI.
 */
import { useMutation, useQuery } from '@tanstack/react-query'
import { ApiClientError } from '../../lib/api'
import { aiApi } from './aiApi'
import type { TranslatePayload } from './types'

export const aiKeys = {
  all: ['ai'] as const,
  status: ['ai', 'status'] as const,
}

/** Czy błąd oznacza brak skonfigurowanego AI (503 ai_not_configured). */
export function isAiNotConfigured(e: unknown): boolean {
  return e instanceof ApiClientError && e.code === 'ai_not_configured'
}

/** Diagnostyka modułu AI — używane do informowania użytkownika o braku konfiguracji. */
export function useAiStatus() {
  return useQuery({
    queryKey: aiKeys.status,
    queryFn: ({ signal }) => aiApi.ping(signal),
    staleTime: 5 * 60_000,
    retry: 0,
  })
}

export function useSummarize() {
  return useMutation({
    mutationFn: (text: string) => aiApi.summarize(text).then((r) => r.summary),
  })
}

export function useDraft() {
  return useMutation({
    mutationFn: (vars: { context: string; instruction: string }) =>
      aiApi.draft(vars.context, vars.instruction).then((r) => r.draft),
  })
}

export function useTriage() {
  return useMutation({
    mutationFn: (text: string) => aiApi.triage(text).then((r) => r.result),
  })
}

export function useTranslate() {
  return useMutation({
    mutationFn: (payload: TranslatePayload) => aiApi.translate(payload),
  })
}
