// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'

/**
 * ClaudeService — cienki klient HTTP do Anthropic Messages API (przez globalny fetch).
 *
 * Klucz API pochodzi z ANTHROPIC_API_KEY (środowisko / sekret-store — NIE z dysku, lekcja z audytu).
 * Gdy klucza brak, moduł nadal startuje (NIE wywracamy aplikacji), a wywołania zwracają
 * czytelny błąd 503 'ai_not_configured'.
 *
 * Modele (warstwy kosztowe):
 *  - default  ('claude-sonnet-4-6')  — zrównoważony, codzienne zadania (draft, triage),
 *  - heavy    ('claude-opus-4-8')    — trudne/długie podsumowania, wymagające rozumowanie,
 *  - bulk     ('claude-haiku-4-5')   — tanie, masowe operacje (np. szybka klasyfikacja).
 */

export type ClaudeModelTier = 'default' | 'heavy' | 'bulk'

const MODELS: Record<ClaudeModelTier, string> = {
  default: 'claude-sonnet-4-6',
  heavy: 'claude-opus-4-8',
  bulk: 'claude-haiku-4-5',
}

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'

/** Domyślny budżet czasowy na pojedyncze wywołanie LLM (ms). */
const DEFAULT_TIMEOUT_MS = 60_000

export interface ClaudeMessageOptions {
  /** Warstwa modelu (domyślnie 'default'). */
  tier?: ClaudeModelTier
  /** Instrukcja systemowa (rola/zasady dla modelu). */
  system?: string
  /** Maksymalna liczba tokenów odpowiedzi. */
  maxTokens?: number
  /** Temperatura próbkowania (0..1). */
  temperature?: number
  /** Limit czasu w ms (Promise.race z fetch + AbortController). */
  timeoutMs?: number
}

interface AnthropicContentBlock {
  type: string
  text?: string
}

interface AnthropicResponse {
  content?: AnthropicContentBlock[]
  stop_reason?: string
  usage?: { input_tokens?: number; output_tokens?: number }
}

/** Wynik wywołania z metadanymi zużycia (do AiAudit/rozliczalności). */
export interface ClaudeCompletion {
  text: string
  model: string
  tokensIn: number
  tokensOut: number
}

@Injectable()
export class ClaudeService {
  private readonly logger = new Logger(ClaudeService.name)
  private readonly apiKey = process.env.ANTHROPIC_API_KEY || ''

  /** Czy klient ma skonfigurowany klucz (do health/diagnostyki). */
  get configured(): boolean {
    return this.apiKey.length > 0
  }

  /** Zwraca identyfikator modelu dla danej warstwy. */
  modelFor(tier: ClaudeModelTier = 'default'): string {
    return MODELS[tier]
  }

  /**
   * Niskopoziomowe wywołanie: jeden prompt użytkownika -> tekst odpowiedzi.
   * Rzuca ServiceUnavailableException('ai_not_configured') gdy brak klucza.
   * Surowe komunikaty błędów Anthropic NIE wyciekają do klienta — logujemy je tu,
   * a na zewnątrz oddajemy ogólny 'ai_upstream_error'.
   */
  async complete(prompt: string, opts: ClaudeMessageOptions = {}): Promise<string> {
    const { text } = await this.completeWithUsage(prompt, opts)
    return text
  }

  /**
   * Jak complete(), ale zwraca też metadane zużycia (model, tokensIn, tokensOut).
   * Używaj, gdy potrzebujesz zapisu do AiAudit (rozliczalność/RODO).
   * Rzuca ServiceUnavailableException('ai_not_configured') gdy brak klucza.
   */
  async completeWithUsage(prompt: string, opts: ClaudeMessageOptions = {}): Promise<ClaudeCompletion> {
    if (!this.configured) {
      this.logger.warn('Wywołanie AI bez ANTHROPIC_API_KEY — zwracam 503 ai_not_configured')
      throw new ServiceUnavailableException({ error: 'ai_not_configured' })
    }

    const tier = opts.tier ?? 'default'
    const model = MODELS[tier]
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS

    const body = {
      model,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0.4,
      ...(opts.system ? { system: opts.system } : {}),
      messages: [{ role: 'user', content: prompt }],
    }

    const ac = new AbortController()
    // Twardy timeout: AbortController + Promise.race (audyt — żadne wywołanie sieciowe bez budżetu czasu).
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      const res = await Promise.race([
        fetch(ANTHROPIC_URL, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': this.apiKey,
            'anthropic-version': ANTHROPIC_VERSION,
          },
          body: JSON.stringify(body),
          signal: ac.signal,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('ai_timeout')), timeoutMs + 1_000),
        ),
      ])

      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        this.logger.error(`Anthropic API ${res.status}: ${detail.slice(0, 500)}`)
        throw new ServiceUnavailableException({ error: 'ai_upstream_error' })
      }

      const json = (await res.json()) as AnthropicResponse
      const text = (json.content ?? [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text as string)
        .join('\n')
        .trim()

      if (!text) {
        this.logger.error(`Pusta odpowiedź modelu ${model} (stop_reason=${json.stop_reason})`)
        throw new ServiceUnavailableException({ error: 'ai_empty_response' })
      }
      return {
        text,
        model,
        tokensIn: json.usage?.input_tokens ?? 0,
        tokensOut: json.usage?.output_tokens ?? 0,
      }
    } catch (e) {
      if (e instanceof ServiceUnavailableException) throw e
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.error(`Błąd wywołania Anthropic (${model}): ${msg}`)
      throw new ServiceUnavailableException({ error: 'ai_upstream_error' })
    } finally {
      clearTimeout(timer)
    }
  }

  /**
   * Podsumowanie wątku korespondencji. Cięższe rozumowanie -> warstwa 'heavy' (Opus).
   * @param text złączona treść wątku (po stronie wołającego — już z bazy, scopowana po tenancie).
   */
  async summarizeThread(text: string): Promise<string> {
    const system =
      'Jesteś asystentem skrzynki w polskiej platformie biznesowej. ' +
      'Streszczasz wątki korespondencji zwięźle, rzeczowo i wyłącznie po polsku. ' +
      'Wskaż kluczowe ustalenia, otwarte kwestie oraz oczekiwane działania (kto, co, do kiedy).'
    const prompt =
      'Streść poniższy wątek wiadomości. Zwróć: (1) krótkie podsumowanie 2-4 zdania, ' +
      '(2) listę zadań/decyzji do podjęcia (jeśli są).\n\n--- WĄTEK ---\n' +
      this.clamp(text, 60_000)
    return this.complete(prompt, { tier: 'heavy', maxTokens: 1024, temperature: 0.3 })
  }

  /**
   * Propozycja odpowiedzi (smart-reply). Codzienne zadanie -> warstwa 'default' (Sonnet).
   * @param context treść/kontekst, na który odpowiadamy.
   * @param instruction wytyczna od użytkownika (ton, język, intencja).
   */
  async draftReply(context: string, instruction: string): Promise<string> {
    const system =
      'Jesteś asystentem redagującym profesjonalne wiadomości e-mail po polsku ' +
      '(chyba że użytkownik poprosi o inny język). Piszesz uprzejmie, konkretnie, bez zbędnych ozdobników. ' +
      'Zwracasz wyłącznie treść wiadomości — bez komentarzy meta.'
    const prompt =
      `Wytyczna użytkownika: ${this.clamp(instruction, 4_000)}\n\n` +
      `Kontekst (wiadomość/wątek, na który odpowiadamy):\n${this.clamp(context, 40_000)}\n\n` +
      'Zredaguj propozycję odpowiedzi.'
    return this.complete(prompt, { tier: 'default', maxTokens: 1024, temperature: 0.5 })
  }

  /**
   * Triage wiadomości — szybka klasyfikacja. Masowe/tanie -> warstwa 'bulk' (Haiku).
   * Prosimy o zwięzłą odpowiedź w formacie JSON (kategoria, priorytet, czy wymaga akcji).
   */
  async triage(text: string): Promise<string> {
    const system =
      'Jesteś filtrem triażu wiadomości. Klasyfikujesz po polsku. ' +
      'Odpowiadasz wyłącznie zwięzłym obiektem JSON, bez dodatkowego tekstu.'
    const prompt =
      'Sklasyfikuj wiadomość i zwróć JSON o polach: ' +
      '{"kategoria": "sprzedaz|wsparcie|faktura|spam|inne", ' +
      '"priorytet": "wysoki|sredni|niski", "wymagaDzialania": true|false, ' +
      '"uzasadnienie": "jedno zdanie"}.\n\n--- WIADOMOŚĆ ---\n' +
      this.clamp(text, 20_000)
    return this.complete(prompt, { tier: 'bulk', maxTokens: 512, temperature: 0.1 })
  }

  /** Jak summarizeThread, ale z metadanymi zużycia (do AiAudit). */
  async summarizeThreadWithUsage(text: string): Promise<ClaudeCompletion> {
    const system =
      'Jesteś asystentem skrzynki w polskiej platformie biznesowej. ' +
      'Streszczasz wątki korespondencji zwięźle, rzeczowo i wyłącznie po polsku. ' +
      'Wskaż kluczowe ustalenia, otwarte kwestie oraz oczekiwane działania (kto, co, do kiedy).'
    const prompt =
      'Streść poniższy wątek wiadomości. Zwróć: (1) krótkie podsumowanie 2-4 zdania, ' +
      '(2) listę zadań/decyzji do podjęcia (jeśli są).\n\n--- WĄTEK ---\n' +
      this.clamp(text, 60_000)
    return this.completeWithUsage(prompt, { tier: 'heavy', system, maxTokens: 1024, temperature: 0.3 })
  }

  /** Jak draftReply, ale z metadanymi zużycia (do AiAudit). */
  async draftReplyWithUsage(context: string, instruction: string): Promise<ClaudeCompletion> {
    const system =
      'Jesteś asystentem redagującym profesjonalne wiadomości e-mail po polsku ' +
      '(chyba że użytkownik poprosi o inny język). Piszesz uprzejmie, konkretnie, bez zbędnych ozdobników. ' +
      'Zwracasz wyłącznie treść wiadomości — bez komentarzy meta.'
    const prompt =
      `Wytyczna użytkownika: ${this.clamp(instruction, 4_000)}\n\n` +
      `Kontekst (wiadomość/wątek, na który odpowiadamy):\n${this.clamp(context, 40_000)}\n\n` +
      'Zredaguj propozycję odpowiedzi.'
    return this.completeWithUsage(prompt, { tier: 'default', system, maxTokens: 1024, temperature: 0.5 })
  }

  /** Jak triage, ale z metadanymi zużycia (do AiAudit). */
  async triageWithUsage(text: string): Promise<ClaudeCompletion> {
    const system =
      'Jesteś filtrem triażu wiadomości. Klasyfikujesz po polsku. ' +
      'Odpowiadasz wyłącznie zwięzłym obiektem JSON, bez dodatkowego tekstu.'
    const prompt =
      'Sklasyfikuj wiadomość i zwróć JSON o polach: ' +
      '{"kategoria": "sprzedaz|wsparcie|faktura|spam|inne", ' +
      '"priorytet": "wysoki|sredni|niski", "wymagaDzialania": true|false, ' +
      '"uzasadnienie": "jedno zdanie"}.\n\n--- WIADOMOŚĆ ---\n' +
      this.clamp(text, 20_000)
    return this.completeWithUsage(prompt, { tier: 'bulk', system, maxTokens: 512, temperature: 0.1 })
  }

  /** Przycina nadmiarowo długie wejście, by nie przekroczyć rozsądnego okna kontekstu. */
  private clamp(s: string, max: number): string {
    if (s.length <= max) return s
    return s.slice(0, max) + '\n[...obcięto...]'
  }
}
