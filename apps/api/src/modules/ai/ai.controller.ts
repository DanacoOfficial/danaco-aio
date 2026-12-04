// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth, PermissionsGuard, RequirePermissions } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { ClaudeService, type ClaudeCompletion } from './claude.service.js'
import { TranslateService } from './translate.service.js'
import { AuditService } from './audit.service.js'
import { RagService } from './rag.service.js'

/**
 * Kontroler AI — wszystkie endpointy za AuthGuard + PermissionsGuard('ai.use').
 * Walidacja wejścia: zod (ręczny parse — czytelny błąd 400 'invalid_input').
 * Endpointy: ping (diagnostyka), summarize, draft, triage, translate, search (RAG), audit (zużycie).
 * Po każdym wywołaniu domenowym zapisujemy AiAudit (rozliczalność / RODO), scoped tenantId+userId.
 */

const summarizeSchema = z.object({
  text: z.string().min(1, 'Pusty tekst').max(200_000),
})

const draftSchema = z.object({
  context: z.string().min(1).max(200_000),
  instruction: z.string().min(1, 'Brak instrukcji').max(4_000),
})

const triageSchema = z.object({
  text: z.string().min(1).max(100_000),
})

const translateSchema = z.object({
  text: z.string().min(1).max(50_000),
  targetLang: z.string().min(2).max(10),
  sourceLang: z.string().min(2).max(10).optional(),
})

const searchSchema = z.object({
  query: z.string().min(1, 'Puste zapytanie').max(2_000),
  limit: z.number().int().positive().max(50).optional(),
})

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  action: z.enum(['summarize', 'draft', 'triage', 'translate', 'search']).optional(),
})

@Controller('ai')
@UseGuards(AuthGuard, PermissionsGuard)
export class AiController {
  constructor(
    private readonly claude: ClaudeService,
    private readonly translateService: TranslateService,
    private readonly audit: AuditService,
    private readonly rag: RagService,
  ) {}

  /** Diagnostyka modułu (nie ujawnia klucza, tylko fakt konfiguracji). */
  @Get('ping')
  @RequirePermissions('ai.use')
  ping() {
    return {
      module: 'ai',
      ok: true,
      configured: this.claude.configured,
      models: ['claude-opus-4-8', 'claude-sonnet-4-6', 'claude-haiku-4-5'],
    }
  }

  /** Podsumowanie wątku (model heavy). Po wywołaniu zapis AiAudit. */
  @Post('summarize')
  @RequirePermissions('ai.use')
  async summarize(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const { text } = this.parse(summarizeSchema, body)
    const res = await this.claude.summarizeThreadWithUsage(text)
    await this.recordUsage(auth, 'summarize', res)
    return { summary: res.text }
  }

  /** Propozycja odpowiedzi (model default). Po wywołaniu zapis AiAudit. */
  @Post('draft')
  @RequirePermissions('ai.use')
  async draft(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const { context, instruction } = this.parse(draftSchema, body)
    const res = await this.claude.draftReplyWithUsage(context, instruction)
    await this.recordUsage(auth, 'draft', res)
    return { draft: res.text }
  }

  /** Triage/klasyfikacja wiadomości (model bulk). Po wywołaniu zapis AiAudit. */
  @Post('triage')
  @RequirePermissions('ai.use')
  async triage(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const { text } = this.parse(triageSchema, body)
    const res = await this.claude.triageWithUsage(text)
    await this.recordUsage(auth, 'triage', res)
    return { result: res.text }
  }

  /** Tłumaczenie (DeepL -> fallback Claude, z cache). Po wywołaniu zapis AiAudit. */
  @Post('translate')
  @RequirePermissions('ai.use')
  async translate(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const { text, targetLang, sourceLang } = this.parse(translateSchema, body)
    const res = await this.translateService.translate(text, targetLang, sourceLang)
    // Engine 'cache' nie obciąża modelu — zapisujemy model tylko dla realnego wywołania Claude.
    await this.audit.record(auth.tenantId, auth.userId, {
      action: 'translate',
      model: res.engine === 'claude' ? this.claude.modelFor('default') : res.engine,
    })
    return res
  }

  /**
   * RAG: wyszukiwanie pełnotekstowe po wiadomościach tenanta (UnifiedMessage, scoped).
   * Zwraca dopasowane wiadomości (skróty). Audyt jako action 'search' (bez tokenów LLM).
   */
  @Post('search')
  @RequirePermissions('ai.use')
  async search(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const { query, limit } = this.parse(searchSchema, body)
    const res = await this.rag.search(auth.tenantId, query, limit)
    await this.audit.record(auth.tenantId, auth.userId, { action: 'search', model: null })
    return res
  }

  /** Lista zużycia AI dla tenanta (rozliczalność / RODO). Scoped po tenantId. */
  @Get('audit')
  @RequirePermissions('ai.use')
  async auditList(@CurrentAuth() auth: AuthContext, @Query() query: unknown) {
    const { limit, offset, action } = this.parse(auditQuerySchema, query)
    return this.audit.list(auth.tenantId, { limit, offset, action })
  }

  /** Zapis zdarzenia zużycia LLM (action z tokenami i modelem). Best-effort w AuditService. */
  private async recordUsage(
    auth: AuthContext,
    action: 'summarize' | 'draft' | 'triage',
    res: ClaudeCompletion,
  ): Promise<void> {
    await this.audit.record(auth.tenantId, auth.userId, {
      action,
      model: res.model,
      tokensIn: res.tokensIn,
      tokensOut: res.tokensOut,
    })
  }

  /** Wspólny parser zod — nie wyciekamy szczegółów walidacji poza ogólny komunikat. */
  private parse<T>(schema: z.ZodType<T>, body: unknown): T {
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      throw new BadRequestException({ error: 'invalid_input' })
    }
    return parsed.data
  }
}
