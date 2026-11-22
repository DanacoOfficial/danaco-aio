// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../core/prisma.service.js'

/**
 * AuditService — zapis i odczyt zdarzeń zużycia AI (model AiAudit).
 *
 * Cel: rozliczalność i RODO. Po KAŻDYM wywołaniu LLM zapisujemy zdarzenie
 * (action/model/tokensIn/tokensOut) scopowane po tenantId + userId.
 *
 * KRYTYCZNE (multi-tenant): zapis i każde zapytanie listujące SCOPUJEMY po auth.tenantId.
 * Zapis audytu nie może wywrócić właściwej operacji AI — błąd zapisu logujemy i połykamy
 * (best-effort), bo to ścieżka poboczna względem odpowiedzi dla użytkownika.
 *
 * UWAGA prywatność: NIE zapisujemy treści promptu ani odpowiedzi — wyłącznie metadane
 * (rodzaj akcji, model, liczba tokenów). Wystarcza to do rozliczeń i zużycia, a minimalizuje
 * przetwarzanie danych (data minimization).
 */

/** Dozwolone rodzaje akcji audytowanych. */
export type AiAuditAction = 'summarize' | 'draft' | 'triage' | 'translate' | 'search'

export interface AiAuditRecordInput {
  action: AiAuditAction
  /** Identyfikator modelu (np. 'claude-opus-4-8'); null gdy nie dotyczy (np. cache/DeepL). */
  model?: string | null
  tokensIn?: number
  tokensOut?: number
}

export interface AiAuditListItem {
  id: string
  action: string
  model: string | null
  tokensIn: number
  tokensOut: number
  createdAt: Date
}

export interface AiAuditListResult {
  items: AiAuditListItem[]
  total: number
  totals: { tokensIn: number; tokensOut: number }
  limit: number
  offset: number
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Zapisuje zdarzenie zużycia AI. Best-effort — błąd zapisu NIE propaguje (loguje i połyka),
   * by audyt nie wywracał właściwej odpowiedzi AI.
   */
  async record(tenantId: string, userId: string, input: AiAuditRecordInput): Promise<void> {
    try {
      await this.prisma.aiAudit.create({
        data: {
          tenantId,
          userId,
          action: input.action,
          model: input.model ?? null,
          tokensIn: Math.max(0, Math.trunc(input.tokensIn ?? 0)),
          tokensOut: Math.max(0, Math.trunc(input.tokensOut ?? 0)),
        },
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.logger.error(`Nie zapisano AiAudit (${input.action}) tenant=${tenantId}: ${msg}`)
    }
  }

  /**
   * Lista zdarzeń zużycia dla tenanta (rozliczalność/RODO). Scopowana po tenantId.
   * Zwraca stronę wyników, łączną liczbę oraz sumy tokenów.
   */
  async list(
    tenantId: string,
    opts: { limit?: number; offset?: number; userId?: string; action?: AiAuditAction } = {},
  ): Promise<AiAuditListResult> {
    const limit = Math.min(Math.max(1, opts.limit ?? 50), 200)
    const offset = Math.max(0, opts.offset ?? 0)
    const where = {
      tenantId,
      ...(opts.userId ? { userId: opts.userId } : {}),
      ...(opts.action ? { action: opts.action } : {}),
    }

    const [items, total, agg] = await this.prisma.$transaction([
      this.prisma.aiAudit.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        select: {
          id: true,
          action: true,
          model: true,
          tokensIn: true,
          tokensOut: true,
          createdAt: true,
        },
      }),
      this.prisma.aiAudit.count({ where }),
      this.prisma.aiAudit.aggregate({ where, _sum: { tokensIn: true, tokensOut: true } }),
    ])

    return {
      items,
      total,
      totals: {
        tokensIn: agg._sum.tokensIn ?? 0,
        tokensOut: agg._sum.tokensOut ?? 0,
      },
      limit,
      offset,
    }
  }
}
