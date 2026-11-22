// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { Conversation, UnifiedMessage as PrismaUnifiedMessage } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import type {
  ChannelType,
  MessageDirection,
  UnifiedAddress,
  UnifiedAttachment,
  UnifiedConversation,
  UnifiedMessage,
} from './types.js'
import type { AuthContext } from '../../tenancy/types.js'

/**
 * ConversationStore — zunifikowany magazyn konwersacji/wiadomości oparty o modele Prisma
 * Conversation i UnifiedMessage. KRYTYCZNE: każde zapytanie scopowane po tenantId
 * (izolacja multi-tenant). Mapuje rekordy bazy <-> kontrakty UnifiedConversation/UnifiedMessage.
 *
 * To wspólna warstwa dla wszystkich kanałów (email/whatsapp/messenger/...). Konektory
 * normalizują dane wejściowe, a render skrzynki zunifikowanej czyta stąd niezależnie od kanału.
 */
@Injectable()
export class ConversationStore {
  private readonly logger = new Logger(ConversationStore.name)
  // Limity paginacji — ochrona przed nadmiernym poborem (audyt).
  private readonly MAX_LIMIT = 200
  private readonly DEFAULT_LIMIT = 50

  constructor(private readonly prisma: PrismaService) {}

  private clampLimit(limit?: number): number {
    if (!limit || limit <= 0) return this.DEFAULT_LIMIT
    return Math.min(limit, this.MAX_LIMIT)
  }

  private clampOffset(offset?: number): number {
    if (!offset || offset < 0) return 0
    return offset
  }

  // ---------- konwersacje ----------

  async listConversations(
    auth: AuthContext,
    opts?: { channel?: ChannelType; limit?: number; offset?: number },
  ): Promise<UnifiedConversation[]> {
    const where: { tenantId: string; channel?: string } = { tenantId: auth.tenantId }
    if (opts?.channel) where.channel = opts.channel
    const rows = await this.prisma.conversation.findMany({
      where,
      orderBy: { lastMessageAt: 'desc' },
      take: this.clampLimit(opts?.limit),
      skip: this.clampOffset(opts?.offset),
    })
    // Uczestników wyliczamy z wiadomości tylko na żądanie (lista trzyma to lekko: pusta lista).
    return rows.map((c) => this.mapConversation(c, []))
  }

  /** Pobiera konwersację SCOPOWANĄ po tenantId; 404 gdy nie istnieje lub należy do innego tenanta. */
  async getConversation(auth: AuthContext, conversationId: string): Promise<UnifiedConversation> {
    const c = await this.prisma.conversation.findFirst({
      where: { id: conversationId, tenantId: auth.tenantId },
    })
    if (!c) throw new NotFoundException({ error: 'conversation_not_found' })
    return this.mapConversation(c, await this.participantsOf(auth, conversationId))
  }

  // ---------- wiadomości ----------

  async listMessages(
    auth: AuthContext,
    conversationId: string,
    opts?: { limit?: number; offset?: number; search?: string },
  ): Promise<{ total: number; messages: UnifiedMessage[] }> {
    // Najpierw potwierdź własność konwersacji (scope), inaczej 404.
    await this.getConversation(auth, conversationId)

    const where: {
      tenantId: string
      conversationId: string
      OR?: { subject?: { contains: string; mode: 'insensitive' }; bodyText?: { contains: string; mode: 'insensitive' } }[]
    } = { tenantId: auth.tenantId, conversationId }
    if (opts?.search) {
      where.OR = [
        { subject: { contains: opts.search, mode: 'insensitive' } },
        { bodyText: { contains: opts.search, mode: 'insensitive' } },
      ]
    }

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.unifiedMessage.count({ where }),
      this.prisma.unifiedMessage.findMany({
        where,
        orderBy: { sentAt: 'asc' },
        take: this.clampLimit(opts?.limit),
        skip: this.clampOffset(opts?.offset),
      }),
    ])
    return { total, messages: rows.map((m) => this.mapMessage(m)) }
  }

  async getMessage(auth: AuthContext, conversationId: string, messageId: string): Promise<UnifiedMessage> {
    const m = await this.prisma.unifiedMessage.findFirst({
      where: { id: messageId, conversationId, tenantId: auth.tenantId },
    })
    if (!m) throw new NotFoundException({ error: 'message_not_found' })
    return this.mapMessage(m)
  }

  /** Zapisuje wiadomość wychodzącą (kierunek 'out') i podbija lastMessageAt konwersacji. */
  async appendOutgoing(
    auth: AuthContext,
    msg: {
      conversationId: string
      channel: ChannelType
      from: UnifiedAddress
      to: UnifiedAddress[]
      subject?: string
      bodyText?: string
      bodyHtml?: string
      externalId?: string
      attachments?: UnifiedAttachment[]
    },
  ): Promise<UnifiedMessage> {
    // Potwierdź własność konwersacji przed zapisem.
    await this.getConversation(auth, msg.conversationId)
    const created = await this.prisma.unifiedMessage.create({
      data: {
        tenantId: auth.tenantId,
        conversationId: msg.conversationId,
        channel: msg.channel,
        direction: 'out',
        fromJson: msg.from as unknown as object,
        toJson: msg.to as unknown as object,
        subject: msg.subject ?? null,
        bodyText: msg.bodyText ?? null,
        bodyHtml: msg.bodyHtml ?? null,
        attachmentsJson: (msg.attachments ?? []) as unknown as object,
        externalId: msg.externalId ?? null,
        status: 'sent',
      },
    })
    await this.prisma.conversation.updateMany({
      where: { id: msg.conversationId, tenantId: auth.tenantId },
      data: { lastMessageAt: created.sentAt },
    })
    return this.mapMessage(created)
  }

  // ---------- pomocnicze ----------

  /** Uczestnicy konwersacji = unikalne adresy z from/to wiadomości (scope: tenantId). */
  private async participantsOf(auth: AuthContext, conversationId: string): Promise<UnifiedAddress[]> {
    const rows = await this.prisma.unifiedMessage.findMany({
      where: { conversationId, tenantId: auth.tenantId },
      select: { fromJson: true, toJson: true },
      take: this.MAX_LIMIT,
    })
    const seen = new Map<string, UnifiedAddress>()
    for (const r of rows) {
      const from = r.fromJson as unknown as UnifiedAddress | null
      if (from?.address) seen.set(from.address.toLowerCase(), from)
      const tos = (r.toJson as unknown as UnifiedAddress[] | null) || []
      for (const t of tos) if (t?.address) seen.set(t.address.toLowerCase(), t)
    }
    return [...seen.values()]
  }

  private mapConversation(c: Conversation, participants: UnifiedAddress[]): UnifiedConversation {
    return {
      id: c.id,
      tenantId: c.tenantId,
      channel: c.channel as ChannelType,
      externalThreadId: c.externalThreadId ?? undefined,
      subject: c.subject ?? undefined,
      participants,
      lastMessageAt: c.lastMessageAt.toISOString(),
      unread: c.unread,
    }
  }

  private mapMessage(m: PrismaUnifiedMessage): UnifiedMessage {
    const from = (m.fromJson as unknown as UnifiedAddress | null) ?? { address: '' }
    const to = (m.toJson as unknown as UnifiedAddress[] | null) ?? []
    const attachments = (m.attachmentsJson as unknown as UnifiedAttachment[] | null) ?? []
    return {
      id: m.id,
      tenantId: m.tenantId,
      channel: m.channel as ChannelType,
      conversationId: m.conversationId,
      direction: m.direction as MessageDirection,
      from,
      to,
      subject: m.subject ?? undefined,
      bodyText: m.bodyText ?? undefined,
      bodyHtml: m.bodyHtml ?? undefined,
      attachments,
      externalId: m.externalId ?? undefined,
      sentAt: m.sentAt.toISOString(),
      flags: {},
    }
  }
}
