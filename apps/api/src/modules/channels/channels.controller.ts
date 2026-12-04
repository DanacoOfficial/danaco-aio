// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth, PermissionsGuard, RequirePermissions } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import type { ChannelType, OutgoingDraft } from './types.js'
import { ChannelsService } from './channels.service.js'

/** Walidacja query/body — zod. Adresy znormalizowane do {name?, address}. */
const addressSchema = z.object({ name: z.string().optional(), address: z.string().min(1) })

const listConvQuerySchema = z.object({
  channel: z.enum(['email', 'whatsapp', 'messenger', 'sms', 'phone', 'internal']).optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
})

const listMsgQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
  search: z.string().min(1).max(200).optional(),
})

const sendSchema = z.object({
  accountRef: z.string().min(1),
  to: z.array(addressSchema).min(1),
  cc: z.array(addressSchema).optional(),
  bcc: z.array(addressSchema).optional(),
  subject: z.string().optional(),
  bodyText: z.string().optional(),
  bodyHtml: z.string().optional(),
  inReplyTo: z.string().optional(),
  references: z.array(z.string()).optional(),
  attachments: z
    .array(z.object({ filename: z.string(), contentBase64: z.string(), contentType: z.string().optional() }))
    .optional(),
})

/**
 * ChannelsController — cienki adapter HTTP nad ChannelsService. Trasy pod /api/channels,
 * za AuthGuard + PermissionsGuard, scope przez @CurrentAuth().tenantId (izolacja multi-tenant).
 * Webhooki Meta są PUBLICZNE (poza AuthGuard) — weryfikacja podpisu/tożsamości w warstwie konektora (TODO).
 */
@Controller('channels')
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  private parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
    const r = schema.safeParse(data)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  /** Lista zarejestrowanych kanałów. */
  @Get()
  @UseGuards(AuthGuard, PermissionsGuard)
  @RequirePermissions('channels.manage')
  list() {
    return { channels: this.channels.listChannels() }
  }

  /** Konwersacje skrzynki zunifikowanej (opcjonalny filtr ?channel=). */
  @Get('conversations')
  @UseGuards(AuthGuard, PermissionsGuard)
  @RequirePermissions('mail.read')
  async conversations(@CurrentAuth() auth: AuthContext, @Query() query: unknown) {
    const q = this.parse(listConvQuerySchema, query)
    return this.channels.listConversations(auth, {
      channel: q.channel as ChannelType | undefined,
      limit: q.limit,
      offset: q.offset,
    })
  }

  /** Wiadomości danej konwersacji (scope: tenant; 404 gdy obca). */
  @Get(':conversationId/messages')
  @UseGuards(AuthGuard, PermissionsGuard)
  @RequirePermissions('mail.read')
  async messages(
    @CurrentAuth() auth: AuthContext,
    @Param('conversationId') conversationId: string,
    @Query() query: unknown,
  ) {
    const q = this.parse(listMsgQuerySchema, query)
    return this.channels.listMessages(auth, conversationId, q)
  }

  /** Wysyłka odpowiedzi w konwersacji — kanał ustalany z konwersacji. */
  @Post(':conversationId/send')
  @UseGuards(AuthGuard, PermissionsGuard)
  @RequirePermissions('mail.send')
  async send(
    @CurrentAuth() auth: AuthContext,
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
  ) {
    const d = this.parse(sendSchema, body)
    const draft: OutgoingDraft = {
      to: d.to,
      cc: d.cc,
      bcc: d.bcc,
      subject: d.subject,
      bodyText: d.bodyText,
      bodyHtml: d.bodyHtml,
      inReplyTo: d.inReplyTo,
      references: d.references,
      attachments: d.attachments,
    }
    return this.channels.send(auth, conversationId, d.accountRef, draft)
  }

  /**
   * Webhooki Meta (whatsapp/messenger) PRZENIESIONE do MetaWebhookController
   * (apps/api/src/modules/channels/meta-webhook.controller.ts) — realna weryfikacja podpisu
   * X-Hub-Signature-256, GET hub.challenge i normalizacja przez właściwy konektor. Ten szkielet usunięto,
   * by uniknąć kolizji tras na POST /api/channels/webhook/:provider. ChannelsService.receiveWebhook
   * pozostaje (kompatybilność / testy), lecz nie jest już wpięte do trasy HTTP.
   */
}
