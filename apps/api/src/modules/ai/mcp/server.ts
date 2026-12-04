// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../../core/prisma.service.js'
import { ClaudeService } from '../claude.service.js'
import { RagService } from '../rag.service.js'
import {
  MCP_TOOLS,
  MCP_TOOL_NAMES,
  McpToolInputSchemas,
  isWriteTool,
  type McpToolDescriptor,
  type McpToolName,
} from './tools.js'

/**
 * McpServer — SZKIELET serwera MCP dla Danaco AiO.
 *
 * Zadanie docelowe: wystawić narzędzia (search_mail, get_message, summarize_thread,
 * draft_reply, categorize_message) klientom MCP (np. agent Claude), z twardą izolacją
 * multi-tenant i modelem read-default / write-jako-draft.
 *
 * KRYTYCZNE (multi-tenant): KAŻDE wywołanie narzędzia MUSI dostać tenantId z zaufanego
 * kontekstu sesji (NIE z argumentów modelu) i scopować wszystkie zapytania Prisma po tenantId.
 * tenantId NIGDY nie jest częścią schematu wejścia narzędzia — pochodzi wyłącznie z AuthContext.
 *
 * STATUS: szkielet. Handlery zwracają strukturę, a logikę domenową oznaczono TODO.
 * Transport MCP (stdio / HTTP-SSE) oraz podpięcie pod oficjalny SDK — w kolejnej fazie.
 */

/** Kontekst wykonania narzędzia — wstrzykiwany przez warstwę transportu/sesji, nie przez model. */
export interface McpInvocationContext {
  tenantId: string
  userId: string
}

/** Wynik wywołania narzędzia w modelu read/write. */
export interface McpToolResult {
  ok: boolean
  /** Dla narzędzi zapisowych: czy zwrócono jedynie draft do akceptacji. */
  draft?: boolean
  data?: unknown
  error?: string
}

@Injectable()
export class McpServer {
  private readonly logger = new Logger(McpServer.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeService,
    private readonly rag: RagService,
  ) {}

  /** Lista narzędzi do ogłoszenia klientowi MCP (manifest). */
  listTools(): McpToolDescriptor[] {
    return MCP_TOOL_NAMES.map((n) => MCP_TOOLS[n])
  }

  /**
   * Wywołanie narzędzia. tenantId pochodzi z ctx (zaufany kontekst), NIE z argumentów.
   * Waliduje wejście zod, egzekwuje model read/write.
   */
  async callTool(name: McpToolName, rawArgs: unknown, ctx: McpInvocationContext): Promise<McpToolResult> {
    const descriptor = MCP_TOOLS[name]
    if (!descriptor) return { ok: false, error: 'unknown_tool' }

    const schema = McpToolInputSchemas[name]
    const parsed = schema.safeParse(rawArgs ?? {})
    if (!parsed.success) {
      this.logger.warn(`MCP ${name}: niepoprawne wejście`)
      return { ok: false, error: 'invalid_input' }
    }

    this.logger.log(`MCP ${name} (${descriptor.kind}) tenant=${ctx.tenantId}`)

    try {
      switch (name) {
        case 'search_mail':
          return await this.searchMail(parsed.data as { query: string; channel?: string; limit: number }, ctx)
        case 'get_message':
          return await this.getMessage(parsed.data as { messageId: string }, ctx)
        case 'summarize_thread':
          return await this.summarizeThread(parsed.data as { conversationId: string }, ctx)
        case 'draft_reply':
          return await this.draftReply(parsed.data as { conversationId: string; instruction: string }, ctx)
        case 'categorize_message':
          return await this.categorizeMessage(parsed.data as { messageId: string }, ctx)
        default:
          return { ok: false, error: 'unknown_tool' }
      }
    } catch (e) {
      // Nie wyciekamy surowych błędów do klienta MCP — logujemy lokalnie.
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.error(`MCP ${name} błąd: ${msg}`)
      return { ok: false, error: 'tool_error' }
    }
  }

  // ---------------------------------------------------------------------------
  // Handlery (SZKIELET). Każdy scopuje po ctx.tenantId.
  // ---------------------------------------------------------------------------

  /** READ: wyszukiwanie wiadomości tenanta (FTS przez RagService, scope tenantId z ctx). */
  private async searchMail(
    args: { query: string; channel?: string; limit: number },
    ctx: McpInvocationContext,
  ): Promise<McpToolResult> {
    const res = await this.rag.search(ctx.tenantId, args.query, args.limit)
    return { ok: true, data: { items: res.items, query: res.query } }
  }

  /** READ: pełna treść wiadomości (tylko gdy należy do tenanta). */
  private async getMessage(
    args: { messageId: string },
    ctx: McpInvocationContext,
  ): Promise<McpToolResult> {
    // Wzorzec scopowania: zapytanie ZAWSZE zawiera tenantId.
    const msg = await this.prisma.unifiedMessage.findFirst({
      where: { id: args.messageId, tenantId: ctx.tenantId },
      select: { id: true, subject: true, bodyText: true, fromJson: true, sentAt: true, channel: true },
    })
    if (!msg) return { ok: false, error: 'not_found' }
    return { ok: true, data: msg }
  }

  /** READ: streszczenie wątku (model heavy). */
  private async summarizeThread(
    args: { conversationId: string },
    ctx: McpInvocationContext,
  ): Promise<McpToolResult> {
    const conv = await this.prisma.conversation.findFirst({
      where: { id: args.conversationId, tenantId: ctx.tenantId },
      select: { id: true },
    })
    if (!conv) return { ok: false, error: 'not_found' }
    const text = await this.threadText(args.conversationId, ctx.tenantId)
    if (!text) return { ok: true, data: { summary: '' } }
    const summary = await this.claude.summarizeThread(text)
    return { ok: true, data: { summary } }
  }

  /** Składa tekst wątku (scope tenantId) do kontekstu dla LLM. */
  private async threadText(conversationId: string, tenantId: string): Promise<string> {
    const msgs = await this.prisma.unifiedMessage.findMany({
      where: { conversationId, tenantId },
      orderBy: { sentAt: 'asc' },
      select: { subject: true, bodyText: true, direction: true, sentAt: true },
      take: 50,
    })
    return msgs
      .map((m) => `[${m.direction}] ${m.subject ?? ''}\n${m.bodyText ?? ''}`.trim())
      .join('\n\n---\n\n')
  }

  /**
   * WRITE-jako-draft: NIE wysyła. Zwraca jedynie propozycję treści do akceptacji człowieka.
   */
  private async draftReply(
    args: { conversationId: string; instruction: string },
    ctx: McpInvocationContext,
  ): Promise<McpToolResult> {
    const conv = await this.prisma.conversation.findFirst({
      where: { id: args.conversationId, tenantId: ctx.tenantId },
      select: { id: true },
    })
    if (!conv) return { ok: false, error: 'not_found' }
    if (!isWriteTool('draft_reply')) {
      // sanity-check spójności modelu bezpieczeństwa
      this.logger.error('Naruszenie modelu: draft_reply powinno być write')
    }
    // Model write-jako-draft: budujemy kontekst wątku i generujemy PROPOZYCJĘ — NIE wysyłamy.
    const context = await this.threadText(args.conversationId, ctx.tenantId)
    const draft = await this.claude.draftReply(context, args.instruction)
    return { ok: true, draft: true, data: { draft } }
  }

  /** READ: triage wiadomości (model bulk). */
  private async categorizeMessage(
    args: { messageId: string },
    ctx: McpInvocationContext,
  ): Promise<McpToolResult> {
    const msg = await this.prisma.unifiedMessage.findFirst({
      where: { id: args.messageId, tenantId: ctx.tenantId },
      select: { id: true, bodyText: true, subject: true },
    })
    if (!msg) return { ok: false, error: 'not_found' }
    const raw = await this.claude.triage(`${msg.subject ?? ''}\n${msg.bodyText ?? ''}`.trim())
    // claude.triage zwraca tekst (zwykle JSON); próbujemy sparsować, w razie czego zwracamy surowo.
    let triage: unknown = raw
    try {
      triage = JSON.parse(raw)
    } catch {
      /* model nie zwrócił czystego JSON — przekazujemy tekst */
    }
    return { ok: true, data: { triage } }
  }
}
