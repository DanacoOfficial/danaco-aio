// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  Body,
  Controller,
  Headers,
  Logger,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { Public } from '../../../tenancy/auth.guard.js'
import { McpServer } from './server.js'
import { MCP_TOOLS, MCP_TOOL_NAMES, type McpToolName } from './tools.js'

/**
 * McpController — transport HTTP (JSON-RPC 2.0) dla serwera MCP. Wystawia narzędzia klientom
 * MCP (np. agent Claude) pod POST /api/ai/mcp. Wcześniej serwer MCP NIE był nigdzie wystawiony.
 *
 * BEZPIECZEŃSTWO / multi-tenant:
 *  - Endpoint jest @Public() (poza globalnym AuthGuardem sesyjnym), ale chroniony WŁASNYM
 *    tokenem Bearer (env MCP_BEARER_TOKEN). Brak tokena LUB brak MCP_TENANT_ID -> 503 (wyłączony).
 *  - tenantId pochodzi WYŁĄCZNIE z zaufanego env (MCP_TENANT_ID), NIGDY z żądania/modelu —
 *    cross-tenant niemożliwy. To wiązanie „jeden token = jeden tenant" (model jednodzierżawczy
 *    per deployment). Rejestr tokenów per-tenant w bazie = osobny krok (patrz RAPORT).
 */

interface JsonRpcReq {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: { name?: string; arguments?: unknown } & Record<string, unknown>
}

// Minimalne JSON Schema wejścia narzędzi (dla tools/list) — odzwierciedla McpToolInputSchemas.
const INPUT_SCHEMAS: Record<McpToolName, object> = {
  search_mail: {
    type: 'object',
    properties: {
      query: { type: 'string', minLength: 1, maxLength: 500 },
      channel: { type: 'string', maxLength: 50 },
      limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
    },
    required: ['query'],
  },
  get_message: {
    type: 'object',
    properties: { messageId: { type: 'string', format: 'uuid' } },
    required: ['messageId'],
  },
  summarize_thread: {
    type: 'object',
    properties: { conversationId: { type: 'string', format: 'uuid' } },
    required: ['conversationId'],
  },
  draft_reply: {
    type: 'object',
    properties: {
      conversationId: { type: 'string', format: 'uuid' },
      instruction: { type: 'string', minLength: 1, maxLength: 4000 },
    },
    required: ['conversationId', 'instruction'],
  },
  categorize_message: {
    type: 'object',
    properties: { messageId: { type: 'string', format: 'uuid' } },
    required: ['messageId'],
  },
}

@Public()
@Controller('ai/mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name)

  constructor(private readonly server: McpServer) {}

  @Post()
  async rpc(@Headers('authorization') authz: string | undefined, @Body() body: JsonRpcReq) {
    const token = process.env.MCP_BEARER_TOKEN
    const tenantId = process.env.MCP_TENANT_ID
    const userId = process.env.MCP_USER_ID || 'mcp'
    if (!token || !tenantId) {
      // Świadomie wyłączony, dopóki nie skonfigurowano tokena i powiązanego tenanta.
      throw new ServiceUnavailableException({ error: 'mcp_disabled' })
    }
    const provided = authz?.startsWith('Bearer ') ? authz.slice(7) : undefined
    if (provided !== token) throw new UnauthorizedException({ error: 'mcp_unauthorized' })

    const id = body?.id ?? null
    const method = body?.method
    const ctx = { tenantId, userId }

    if (method === 'initialize') {
      return this.ok(id, {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'danaco-aio', version: process.env.APP_VERSION || '0.1.0' },
        capabilities: { tools: {} },
      })
    }
    if (method === 'tools/list') {
      return this.ok(id, {
        tools: MCP_TOOL_NAMES.map((n) => ({
          name: n,
          description: MCP_TOOLS[n].description,
          inputSchema: INPUT_SCHEMAS[n],
        })),
      })
    }
    if (method === 'tools/call') {
      const name = body?.params?.name as McpToolName | undefined
      if (!name || !MCP_TOOL_NAMES.includes(name)) return this.rpcError(id, -32602, 'unknown_tool')
      const res = await this.server.callTool(name, body?.params?.arguments, ctx)
      // Format MCP tools/call: content[] + isError. Dane zwracamy jako tekst JSON.
      return this.ok(id, {
        content: [{ type: 'text', text: JSON.stringify(res.ok ? (res.data ?? {}) : { error: res.error }) }],
        isError: !res.ok,
        ...(res.draft ? { _meta: { draft: true } } : {}),
      })
    }
    return this.rpcError(id, -32601, 'method_not_found')
  }

  private ok(id: string | number | null, result: unknown) {
    return { jsonrpc: '2.0', id, result }
  }
  private rpcError(id: string | number | null, code: number, message: string) {
    return { jsonrpc: '2.0', id, error: { code, message } }
  }
}
