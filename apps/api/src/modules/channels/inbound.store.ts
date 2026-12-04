// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import { PrismaService } from '../../core/prisma.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import type { ChannelType, UnifiedAddress, UnifiedMessage } from './types.js'

/**
 * InboundStore — zapis wiadomości PRZYCHODZĄCYCH z konektorów komunikatorów (WhatsApp/Messenger)
 * do zunifikowanego magazynu (modele Prisma Conversation/UnifiedMessage). KRYTYCZNE: każde
 * zapytanie scopowane po tenantId (izolacja multi-tenant).
 *
 * Świadomie OSOBNY od ConversationStore (który obsługuje odczyt i wychodzące) — ten plik należy
 * do roli „konektory komunikatorów” i nie nadpisuje ConversationStore. Konwersacje wiążemy po
 * (tenantId, channel, externalThreadId), gdzie externalThreadId to nadawca (wa_id / PSID).
 */
@Injectable()
export class InboundStore {
  private readonly logger = new Logger(InboundStore.name)

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Znajduje lub tworzy konwersację dla wątku (scope: tenantId + channel + externalThreadId).
   * Idempotentne względem powtórnych dostaw webhooka tego samego wątku.
   */
  async upsertConversation(
    auth: AuthContext,
    input: { channel: ChannelType; externalThreadId: string; subject?: string },
  ): Promise<{ id: string }> {
    const existing = await this.prisma.conversation.findFirst({
      where: { tenantId: auth.tenantId, channel: input.channel, externalThreadId: input.externalThreadId },
      select: { id: true },
    })
    if (existing) return existing
    const created = await this.prisma.conversation.create({
      data: {
        tenantId: auth.tenantId,
        channel: input.channel,
        externalThreadId: input.externalThreadId,
        subject: input.subject ?? null,
        lastMessageAt: new Date(),
        unread: 0,
      },
      select: { id: true },
    })
    return created
  }

  /**
   * Zapis wiadomości przychodzącej (kierunek 'in'). Deduplikacja po externalId w obrębie tenanta
   * (powtórne dostawy webhooka Meta są normalne). Podbija lastMessageAt i unread konwersacji.
   */
  async appendIncoming(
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
      sentAt?: string
    },
  ): Promise<UnifiedMessage> {
    if (msg.externalId) {
      const dup = await this.prisma.unifiedMessage.findFirst({
        where: { tenantId: auth.tenantId, externalId: msg.externalId, direction: 'in' },
      })
      if (dup) return this.map(dup)
    }

    const sentAt = msg.sentAt ? new Date(msg.sentAt) : new Date()
    const created = await this.prisma.unifiedMessage.create({
      data: {
        tenantId: auth.tenantId,
        conversationId: msg.conversationId,
        channel: msg.channel,
        direction: 'in',
        fromJson: msg.from as unknown as object,
        toJson: msg.to as unknown as object,
        subject: msg.subject ?? null,
        bodyText: msg.bodyText ?? null,
        bodyHtml: msg.bodyHtml ?? null,
        attachmentsJson: [] as unknown as object,
        externalId: msg.externalId ?? null,
        status: 'delivered',
        sentAt,
      },
    })
    // Podbij konwersację (scope: tenant). increment unread dla przychodzących.
    await this.prisma.conversation.updateMany({
      where: { id: msg.conversationId, tenantId: auth.tenantId },
      data: { lastMessageAt: sentAt, unread: { increment: 1 } },
    })
    return this.map(created)
  }

  private map(m: {
    id: string
    tenantId: string
    conversationId: string
    channel: string
    direction: string
    fromJson: unknown
    toJson: unknown
    subject: string | null
    bodyText: string | null
    bodyHtml: string | null
    externalId: string | null
    sentAt: Date
  }): UnifiedMessage {
    return {
      id: m.id,
      tenantId: m.tenantId,
      channel: m.channel as ChannelType,
      conversationId: m.conversationId,
      direction: m.direction as 'in' | 'out',
      from: (m.fromJson as UnifiedAddress) ?? { address: '' },
      to: (m.toJson as UnifiedAddress[]) ?? [],
      subject: m.subject ?? undefined,
      bodyText: m.bodyText ?? undefined,
      bodyHtml: m.bodyHtml ?? undefined,
      attachments: [],
      externalId: m.externalId ?? undefined,
      sentAt: m.sentAt.toISOString(),
      flags: {},
    }
  }
}
