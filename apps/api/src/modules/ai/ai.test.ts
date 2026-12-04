// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { ServiceUnavailableException } from '@nestjs/common'
import { ClaudeService } from './claude.service.js'
import { TranslateService } from './translate.service.js'
import {
  MCP_TOOLS,
  MCP_TOOL_NAMES,
  McpToolInputSchemas,
  isWriteTool,
} from './mcp/tools.js'
import { McpServer } from './mcp/server.js'

/** Pomocniczy mock odpowiedzi fetch w stylu Anthropic Messages API. */
function anthropicOk(text: string) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' }),
    text: async () => '',
  } as unknown as Response
}

function anthropicErr(status: number) {
  return {
    ok: false,
    status,
    json: async () => ({}),
    text: async () => 'upstream detail (nie powinno wyciec)',
  } as unknown as Response
}

describe('ClaudeService', () => {
  const origKey = process.env.ANTHROPIC_API_KEY
  afterEach(() => {
    process.env.ANTHROPIC_API_KEY = origKey
    vi.restoreAllMocks()
  })

  it('bez klucza: configured=false i 503 ai_not_configured (nie wywraca startu)', async () => {
    delete process.env.ANTHROPIC_API_KEY
    const svc = new ClaudeService()
    expect(svc.configured).toBe(false)
    await expect(svc.summarizeThread('x')).rejects.toBeInstanceOf(ServiceUnavailableException)
    await expect(svc.complete('x')).rejects.toMatchObject({
      response: { error: 'ai_not_configured' },
    })
  })

  it('mapuje warstwy modeli na właściwe identyfikatory', () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    const svc = new ClaudeService()
    expect(svc.modelFor('default')).toBe('claude-sonnet-4-6')
    expect(svc.modelFor('heavy')).toBe('claude-opus-4-8')
    expect(svc.modelFor('bulk')).toBe('claude-haiku-4-5')
  })

  it('complete: zwraca tekst z odpowiedzi modelu', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    const svc = new ClaudeService()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(anthropicOk('odpowiedź'))
    await expect(svc.complete('cześć')).resolves.toBe('odpowiedź')
  })

  it('summarizeThread używa warstwy heavy (opus)', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    const svc = new ClaudeService()
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(anthropicOk('streszczenie'))
    await svc.summarizeThread('długi wątek')
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.model).toBe('claude-opus-4-8')
  })

  it('triage używa warstwy bulk (haiku)', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    const svc = new ClaudeService()
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(anthropicOk('{}'))
    await svc.triage('wiadomość')
    const body = JSON.parse((spy.mock.calls[0][1] as RequestInit).body as string)
    expect(body.model).toBe('claude-haiku-4-5')
  })

  it('błąd upstream nie wycieka surowego komunikatu', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    const svc = new ClaudeService()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(anthropicErr(500))
    await expect(svc.complete('x')).rejects.toMatchObject({
      response: { error: 'ai_upstream_error' },
    })
  })
})

describe('TranslateService', () => {
  const origDeepl = process.env.DEEPL_API_KEY
  afterEach(() => {
    process.env.DEEPL_API_KEY = origDeepl
    vi.restoreAllMocks()
  })

  it('bez DeepL: fallback na Claude', async () => {
    delete process.env.DEEPL_API_KEY
    const claude = { complete: vi.fn().mockResolvedValue('hello') } as unknown as ClaudeService
    const svc = new TranslateService(claude)
    const res = await svc.translate('cześć', 'EN')
    expect(res.engine).toBe('claude')
    expect(res.text).toBe('hello')
    expect(claude.complete).toHaveBeenCalledOnce()
  })

  it('cache: drugie identyczne wywołanie nie idzie do backendu', async () => {
    delete process.env.DEEPL_API_KEY
    const claude = { complete: vi.fn().mockResolvedValue('hello') } as unknown as ClaudeService
    const svc = new TranslateService(claude)
    await svc.translate('cześć', 'EN')
    const second = await svc.translate('cześć', 'EN')
    expect(second.engine).toBe('cache')
    expect((claude.complete as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1)
  })

  it('DeepL preferowany gdy klucz ustawiony', async () => {
    process.env.DEEPL_API_KEY = 'klucz:fx'
    const claude = { complete: vi.fn() } as unknown as ClaudeService
    const svc = new TranslateService(claude)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ translations: [{ text: 'hello', detected_source_language: 'PL' }] }),
      text: async () => '',
    } as unknown as Response)
    const res = await svc.translate('cześć', 'EN')
    expect(res.engine).toBe('deepl')
    expect(res.text).toBe('hello')
    expect(claude.complete).not.toHaveBeenCalled()
  })

  it('pusty target -> błąd', async () => {
    const claude = { complete: vi.fn() } as unknown as ClaudeService
    const svc = new TranslateService(claude)
    await expect(svc.translate('x', '')).rejects.toBeInstanceOf(ServiceUnavailableException)
  })
})

describe('MCP — szkielet narzędzi', () => {
  it('rejestr zawiera wszystkie zadeklarowane narzędzia', () => {
    for (const name of MCP_TOOL_NAMES) {
      expect(MCP_TOOLS[name]).toBeDefined()
      expect(McpToolInputSchemas[name]).toBeDefined()
    }
  })

  it('model read/write: tylko draft_reply jest zapisowy', () => {
    expect(isWriteTool('draft_reply')).toBe(true)
    expect(isWriteTool('search_mail')).toBe(false)
    expect(isWriteTool('get_message')).toBe(false)
    expect(isWriteTool('summarize_thread')).toBe(false)
    expect(isWriteTool('categorize_message')).toBe(false)
  })

  it('schemat search_mail odrzuca puste zapytanie', () => {
    expect(McpToolInputSchemas.search_mail.safeParse({ query: '' }).success).toBe(false)
    expect(McpToolInputSchemas.search_mail.safeParse({ query: 'faktura' }).success).toBe(true)
  })
})

describe('McpServer — izolacja multi-tenant', () => {
  let prisma: any
  let server: McpServer

  beforeEach(() => {
    prisma = {
      unifiedMessage: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      conversation: { findFirst: vi.fn() },
    }
    const claude = {
      summarizeThread: vi.fn().mockResolvedValue('streszczenie'),
      draftReply: vi.fn().mockResolvedValue('treść draftu'),
      triage: vi.fn().mockResolvedValue('{"kategoria":"x"}'),
    } as unknown as ClaudeService
    const rag = { search: vi.fn().mockResolvedValue({ query: '', items: [], limit: 20 }) } as any
    server = new McpServer(prisma, claude, rag)
  })

  it('listTools zwraca manifest wszystkich narzędzi', () => {
    expect(server.listTools().map((t) => t.name).sort()).toEqual([...MCP_TOOL_NAMES].sort())
  })

  it('get_message scopuje zapytanie po tenantId z kontekstu', async () => {
    prisma.unifiedMessage.findFirst.mockResolvedValue({ id: 'm1', subject: 't' })
    await server.callTool(
      'get_message',
      { messageId: '11111111-1111-1111-1111-111111111111' },
      { tenantId: 'T1', userId: 'U1' },
    )
    const where = prisma.unifiedMessage.findFirst.mock.calls[0][0].where
    expect(where.tenantId).toBe('T1')
    expect(where.id).toBe('11111111-1111-1111-1111-111111111111')
  })

  it('niepoprawne wejście -> invalid_input (nie woła bazy)', async () => {
    const res = await server.callTool('get_message', { messageId: 'nie-uuid' }, { tenantId: 'T1', userId: 'U1' })
    expect(res).toMatchObject({ ok: false, error: 'invalid_input' })
    expect(prisma.unifiedMessage.findFirst).not.toHaveBeenCalled()
  })

  it('draft_reply zwraca draft (nie wysyła) gdy konwersacja istnieje', async () => {
    prisma.conversation.findFirst.mockResolvedValue({ id: 'c1' })
    const res = await server.callTool(
      'draft_reply',
      { conversationId: '22222222-2222-2222-2222-222222222222', instruction: 'odpowiedz krótko' },
      { tenantId: 'T1', userId: 'U1' },
    )
    expect(res.ok).toBe(true)
    expect(res.draft).toBe(true)
  })
})
