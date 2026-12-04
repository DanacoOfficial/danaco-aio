// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ClaudeService } from './claude.service.js'

/**
 * TranslateService — proxy tłumaczenia z dwoma backendami:
 *  1. DeepL (gdy ustawiony DEEPL_API_KEY) — preferowany, jakość + szybkość,
 *  2. fallback przez Claude — gdy brak klucza DeepL lub DeepL niedostępny.
 *
 * Cache w pamięci (Map) z TTL — identyczne (text, target, source) nie idzie dwukrotnie do API.
 * Cache jest świadomie globalny dla procesu i NIE zawiera danych wrażliwych poza samym tekstem
 * przekazanym do tłumaczenia; klucz cache nie ujawnia tenanta.
 */

const DEFAULT_TTL_MS = 60 * 60 * 1000 // 1h
const MAX_CACHE_ENTRIES = 1_000
const DEEPL_TIMEOUT_MS = 15_000

interface CacheEntry {
  value: string
  expiresAt: number
}

export interface TranslateResult {
  text: string
  detectedSourceLang?: string
  engine: 'deepl' | 'claude' | 'cache'
}

@Injectable()
export class TranslateService {
  private readonly logger = new Logger(TranslateService.name)
  private readonly deeplKey = process.env.DEEPL_API_KEY || ''
  // Free vs Pro endpoint rozpoznajemy po sufiksie ':fx' w kluczu (konwencja DeepL).
  private readonly deeplUrl = this.deeplKey.endsWith(':fx')
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate'

  private readonly cache = new Map<string, CacheEntry>()

  constructor(private readonly claude: ClaudeService) {}

  /**
   * Tłumaczy tekst na język docelowy. sourceLang opcjonalny (auto-detekcja).
   * Kody języków: ISO 639-1 (np. 'PL', 'EN', 'DE') — normalizowane do wielkich liter.
   */
  async translate(text: string, targetLang: string, sourceLang?: string): Promise<TranslateResult> {
    const target = (targetLang || '').trim().toUpperCase()
    const source = sourceLang ? sourceLang.trim().toUpperCase() : undefined
    if (!text.trim()) return { text: '', engine: 'cache' }
    if (!target) throw new ServiceUnavailableException({ error: 'translate_bad_target' })

    const key = this.cacheKey(text, target, source)
    const hit = this.getCached(key)
    if (hit !== undefined) return { text: hit, engine: 'cache' }

    let result: TranslateResult
    if (this.deeplKey) {
      try {
        result = await this.viaDeepL(text, target, source)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        this.logger.warn(`DeepL niedostępny (${msg}) — fallback na Claude`)
        result = await this.viaClaude(text, target, source)
      }
    } else {
      result = await this.viaClaude(text, target, source)
    }

    this.setCached(key, result.text)
    return result
  }

  /** Tłumaczenie przez DeepL API (x-www-form-urlencoded), z twardym timeoutem. */
  private async viaDeepL(text: string, target: string, source?: string): Promise<TranslateResult> {
    const params = new URLSearchParams()
    params.set('text', text)
    params.set('target_lang', target)
    if (source) params.set('source_lang', source)

    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), DEEPL_TIMEOUT_MS)
    try {
      const res = await fetch(this.deeplUrl, {
        method: 'POST',
        headers: {
          authorization: `DeepL-Auth-Key ${this.deeplKey}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
        signal: ac.signal,
      })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        this.logger.error(`DeepL ${res.status}: ${detail.slice(0, 300)}`)
        throw new Error(`deepl_http_${res.status}`)
      }
      const json = (await res.json()) as {
        translations?: { text: string; detected_source_language?: string }[]
      }
      const tr = json.translations?.[0]
      if (!tr?.text) throw new Error('deepl_empty')
      return { text: tr.text, detectedSourceLang: tr.detected_source_language, engine: 'deepl' }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Fallback: tłumaczenie przez Claude (warstwa 'default'). */
  private async viaClaude(text: string, target: string, source?: string): Promise<TranslateResult> {
    const system =
      'Jesteś tłumaczem maszynowym wysokiej jakości. Tłumaczysz wiernie, zachowując ton, ' +
      'formatowanie i terminologię. Zwracasz WYŁĄCZNIE przetłumaczony tekst — bez komentarzy, ' +
      'bez cudzysłowów, bez objaśnień.'
    const from = source ? `z języka ${source} ` : '(wykryj język źródłowy) '
    const prompt = `Przetłumacz poniższy tekst ${from}na język ${target}:\n\n${text}`
    const out = await this.claude.complete(prompt, { tier: 'default', maxTokens: 2048, temperature: 0.2 })
    return { text: out, detectedSourceLang: source, engine: 'claude' }
  }

  private cacheKey(text: string, target: string, source?: string): string {
    return `${source ?? 'auto'}>${target}:${text}`
  }

  private getCached(key: string): string | undefined {
    const e = this.cache.get(key)
    if (!e) return undefined
    if (e.expiresAt < Date.now()) {
      this.cache.delete(key)
      return undefined
    }
    return e.value
  }

  private setCached(key: string, value: string): void {
    // Prosta ochrona przed nieograniczonym wzrostem: usuń najstarszy wpis przy przepełnieniu.
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    this.cache.set(key, { value, expiresAt: Date.now() + DEFAULT_TTL_MS })
  }
}
