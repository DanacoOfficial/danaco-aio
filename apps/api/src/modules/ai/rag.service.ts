// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../core/prisma.service.js'

/**
 * RagService — wyszukiwanie pełnotekstowe nad UnifiedMessage (skrzynka tenanta) oparte o
 * PostgreSQL Full-Text Search (tsvector/tsquery) z RANKINGIEM trafności (ts_rank).
 *
 * Wcześniej: ILIKE bez rankingu (sort tylko po dacie). Teraz: plainto_tsquery('simple', q)
 * (koniunkcja lexemów) nad to_tsvector('simple', subject || bodyText), sort po ts_rank malejąco,
 * dalej po dacie. Konfiguracja 'simple' — w bazie BRAK słownika 'polish' (stemming PL = osobny
 * krok, patrz RAG-SEMANTIC-PATH.md). Wyniki ZAWSZE scopowane po tenantId (parametr w WHERE).
 *
 * To NIE jest jeszcze wyszukiwanie SEMANTYCZNE (embeddingi) — pgvector i dostawca embeddingów
 * są niedostępne w tym środowisku (zweryfikowane). Pełna semantyka: patrz RAG-SEMANTIC-PATH.md.
 *
 * Zwracamy skróty wiadomości (id, temat, fragment treści, nadawca, data) — kontekst dla LLM/UI.
 */

export interface RagHit {
  id: string
  conversationId: string
  channel: string
  subject: string | null
  /** Krótki fragment treści (do podglądu/kontekstu), przycięty. */
  snippet: string | null
  from: unknown
  sentAt: Date
}

export interface RagSearchResult {
  query: string
  items: RagHit[]
  limit: number
}

/** Maksymalna długość fragmentu treści zwracanego w wynikach. */
const SNIPPET_MAX = 280
/** Maksymalna liczba tokenów zapytania branych pod uwagę (ochrona przed nadużyciem). */
const MAX_TOKENS = 8

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Wyszukuje wiadomości tenanta dopasowane do zapytania.
   * @param tenantId zaufany identyfikator tenanta (z AuthContext) — izolacja multi-tenant.
   * @param query tekst zapytania użytkownika.
   * @param limit maksymalna liczba wyników (1..50, domyślnie 20).
   */
  async search(tenantId: string, query: string, limit = 20): Promise<RagSearchResult> {
    const take = Math.min(Math.max(1, limit), 50)
    const tokens = this.tokenize(query)

    if (tokens.length === 0) {
      return { query, items: [], limit: take }
    }

    // FTS z rankingiem. plainto_tsquery('simple', q) = koniunkcja lexemów zapytania.
    // tenantId jako PARAMETR w WHERE — twarda izolacja multi-tenant. $queryRaw parametryzuje
    // wszystkie ${...} (ochrona przed SQL injection). Sort: trafność (ts_rank) -> data.
    type Row = {
      id: string
      conversationId: string
      channel: string
      subject: string | null
      bodyText: string | null
      fromJson: unknown
      sentAt: Date
    }
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT id,
             "conversationId",
             channel,
             subject,
             "bodyText",
             "fromJson",
             "sentAt"
      FROM "messages_unified"
      WHERE "tenantId" = ${tenantId}
        AND to_tsvector('simple', coalesce(subject, '') || ' ' || coalesce("bodyText", ''))
            @@ plainto_tsquery('simple', ${query})
      ORDER BY ts_rank(
                 to_tsvector('simple', coalesce(subject, '') || ' ' || coalesce("bodyText", '')),
                 plainto_tsquery('simple', ${query})
               ) DESC,
               "sentAt" DESC
      LIMIT ${take}
    `

    const items: RagHit[] = rows.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      channel: m.channel,
      subject: m.subject,
      snippet: this.snippet(m.bodyText, tokens),
      from: m.fromJson,
      sentAt: m.sentAt,
    }))

    return { query, items, limit: take }
  }

  /** Rozbija zapytanie na unikalne tokeny (>=2 znaki), z górnym limitem liczby tokenów. */
  private tokenize(query: string): string[] {
    const seen = new Set<string>()
    for (const raw of (query || '').toLowerCase().split(/\s+/)) {
      const t = raw.trim()
      if (t.length >= 2) seen.add(t)
      if (seen.size >= MAX_TOKENS) break
    }
    return [...seen]
  }

  /**
   * Buduje fragment treści wokół pierwszego trafienia tokenu (jeśli jest),
   * w przeciwnym razie zwraca początek treści. Przycina do SNIPPET_MAX.
   */
  private snippet(body: string | null, tokens: string[]): string | null {
    if (!body) return null
    const text = body.replace(/\s+/g, ' ').trim()
    if (!text) return null
    const lower = text.toLowerCase()
    let idx = -1
    for (const t of tokens) {
      const at = lower.indexOf(t)
      if (at !== -1 && (idx === -1 || at < idx)) idx = at
    }
    if (idx <= 0) return text.slice(0, SNIPPET_MAX)
    const start = Math.max(0, idx - 60)
    const slice = text.slice(start, start + SNIPPET_MAX)
    return (start > 0 ? '…' : '') + slice + (start + SNIPPET_MAX < text.length ? '…' : '')
  }
}
