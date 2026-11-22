// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth, PermissionsGuard, RequirePermissions } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { ChannelAccountsService, type ResolvedAccount } from './channel-accounts.service.js'
import { WhatsappConnector } from './connectors/whatsapp.connector.js'
import { MessengerConnector } from './connectors/messenger.connector.js'
import { channelAccountCreateSchema, channelAccountTypeSchema, channelAccountUpdateSchema } from './dto.js'

/**
 * ChannelAccountsController — CRUD kont kanałów komunikatorów pod /api/channels/accounts.
 * Za AuthGuard + PermissionsGuard (uprawnienie 'channels.manage'), scope przez @CurrentAuth().tenantId.
 * Token nigdy nie jest zwracany do klienta (widok bez tokenu). Kontroler cienki — logika w serwisie.
 */
@Controller('channels/accounts')
@UseGuards(AuthGuard, PermissionsGuard)
@RequirePermissions('channels.manage')
export class ChannelAccountsController {
  constructor(
    private readonly accounts: ChannelAccountsService,
    private readonly whatsapp: WhatsappConnector,
    private readonly messenger: MessengerConnector,
  ) {}

  private parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
    const r = schema.safeParse(data)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  /** Lista kont kanałów tenanta (opcjonalny filtr ?type=). */
  @Get()
  async list(@CurrentAuth() auth: AuthContext, @Query('type') type?: string) {
    const t = type ? this.parse(channelAccountTypeSchema, type) : undefined
    return { accounts: await this.accounts.list(auth, t) }
  }

  @Get(':id')
  async get(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.accounts.get(auth, id)
  }

  @Post()
  async create(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    const input = this.parse(channelAccountCreateSchema, body)
    return this.accounts.create(auth, input)
  }

  @Put(':id')
  async update(@CurrentAuth() auth: AuthContext, @Param('id') id: string, @Body() body: unknown) {
    const input = this.parse(channelAccountUpdateSchema, body)
    return this.accounts.update(auth, id, input)
  }

  @Delete(':id')
  async remove(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.accounts.remove(auth, id)
  }

  /**
   * Test połączenia konta z Meta Graph API (WhatsApp: phone number info; Messenger: /me).
   * Aktualizuje status konta. Zwraca {connected, detail}.
   */
  @Post(':id/test')
  async test(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.accounts.testConnection(auth, id, (acc: ResolvedAccount) => this.probe(auth, acc))
  }

  /** Dobór sondy testowej wg typu konta (deleguje do authStatusForTenant właściwego konektora). */
  private async probe(auth: AuthContext, acc: ResolvedAccount): Promise<{ connected: boolean; detail?: string }> {
    if (acc.type === 'whatsapp') return this.whatsapp.authStatusForTenant(auth, acc.id)
    if (acc.type === 'messenger') return this.messenger.authStatusForTenant(auth, acc.id)
    // SMS: pełna integracja w kolejnej fazie — zwracamy czytelny stan.
    return { connected: false, detail: 'channel_not_configured' }
  }
}
