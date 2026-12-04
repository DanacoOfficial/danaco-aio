// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/**
 * Definicje narzędzi MCP (Model Context Protocol) dla Danaco AiO.
 *
 * MODEL BEZPIECZEŃSTWA — read-default / write-jako-draft:
 *  - narzędzia odczytowe (read) wykonują się od razu, zawsze scopowane po tenantId;
 *  - narzędzia zapisowe (write) NIGDY nie wysyłają niczego samodzielnie — produkują
 *    jedynie wersję roboczą (draft), którą zatwierdza człowiek (human-in-the-loop).
 *
 * To jest SZKIELET: schematy wejścia + metadane. Faktyczne wykonanie (handlery)
 * podłącza warstwa serwera MCP — patrz server.ts (TODO).
 */

export type McpToolKind = 'read' | 'write'

/** Nazwy narzędzi MCP udostępnianych klientom (np. Claude Desktop / agent). */
export const MCP_TOOL_NAMES = [
  'search_mail',
  'get_message',
  'summarize_thread',
  'draft_reply',
  'categorize_message',
] as const

export type McpToolName = (typeof MCP_TOOL_NAMES)[number]

/** Schematy wejścia (zod) dla poszczególnych narzędzi. */
export const McpToolInputSchemas = {
  search_mail: z.object({
    query: z.string().min(1, 'Zapytanie nie może być puste').max(500),
    channel: z.string().max(50).optional(),
    limit: z.number().int().min(1).max(50).default(20),
  }),
  get_message: z.object({
    messageId: z.string().uuid('Wymagany identyfikator wiadomości (UUID)'),
  }),
  summarize_thread: z.object({
    conversationId: z.string().uuid('Wymagany identyfikator konwersacji (UUID)'),
  }),
  draft_reply: z.object({
    conversationId: z.string().uuid('Wymagany identyfikator konwersacji (UUID)'),
    instruction: z.string().min(1).max(4_000),
  }),
  categorize_message: z.object({
    messageId: z.string().uuid('Wymagany identyfikator wiadomości (UUID)'),
  }),
} as const

export type McpToolInput<T extends McpToolName> = z.infer<(typeof McpToolInputSchemas)[T]>

export interface McpToolDescriptor {
  name: McpToolName
  kind: McpToolKind
  /** Krótki, czytelny dla modelu opis (po polsku). */
  description: string
}

/**
 * Rejestr narzędzi — opis + klasyfikacja read/write.
 * Narzędzia 'write' (draft_reply) muszą przejść przez akceptację użytkownika.
 */
export const MCP_TOOLS: Record<McpToolName, McpToolDescriptor> = {
  search_mail: {
    name: 'search_mail',
    kind: 'read',
    description:
      'Wyszukuje wiadomości w skrzynce bieżącego tenanta (po treści/temacie). Zwraca skrót wyników.',
  },
  get_message: {
    name: 'get_message',
    kind: 'read',
    description: 'Pobiera pełną treść pojedynczej wiadomości (scopowane po tenancie).',
  },
  summarize_thread: {
    name: 'summarize_thread',
    kind: 'read',
    description: 'Streszcza wątek konwersacji za pomocą modelu (warstwa heavy).',
  },
  draft_reply: {
    name: 'draft_reply',
    kind: 'write',
    description:
      'Przygotowuje WERSJĘ ROBOCZĄ odpowiedzi (draft). NIE wysyła — wymaga akceptacji człowieka.',
  },
  categorize_message: {
    name: 'categorize_message',
    kind: 'read',
    description: 'Klasyfikuje wiadomość (triage): kategoria, priorytet, czy wymaga działania.',
  },
}

/** Czy narzędzie jest zapisowe (wymaga ścieżki draft + akceptacji). */
export function isWriteTool(name: McpToolName): boolean {
  return MCP_TOOLS[name].kind === 'write'
}
