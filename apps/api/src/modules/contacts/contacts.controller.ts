// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Body, Controller, Delete, Get, Param, Post, Put, Query, Res, UseGuards } from '@nestjs/common'
import type { Response } from 'express'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { ContactsService } from './contacts.service.js'

/**
 * ContactsController — cienki adapter HTTP nad ContactsService. Trasy pod /api/contacts,
 * za globalnym AuthGuard (CoreModule), scopowane przez @CurrentAuth().tenantId (multi-tenant).
 * Walidacja zod realizowana w serwisie (spójny 400).
 */
@Controller('contacts')
@UseGuards(AuthGuard)
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get('ping')
  ping() {
    return { module: 'contacts', ok: true }
  }

  // ---------- import / eksport vCard ----------
  // (przed :contactId, by 'import'/'export' nie były łapane jako id)

  @Post('import')
  importVcard(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.contacts.importVcard(auth, body)
  }

  @Get('export')
  async exportVcard(@CurrentAuth() auth: AuthContext, @Query() query: unknown, @Res() res: Response) {
    const out = await this.contacts.exportVcard(auth, query)
    res.setHeader('Content-Type', 'text/vcard; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(out.filename)}`)
    res.send(out.vcard)
  }

  // ---------- CRUD ----------

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() query: unknown) {
    return this.contacts.list(auth, query)
  }

  @Post()
  create(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.contacts.create(auth, body)
  }

  @Get(':contactId')
  get(@CurrentAuth() auth: AuthContext, @Param('contactId') contactId: string) {
    return this.contacts.get(auth, contactId)
  }

  @Put(':contactId')
  update(@CurrentAuth() auth: AuthContext, @Param('contactId') contactId: string, @Body() body: unknown) {
    return this.contacts.update(auth, contactId, body)
  }

  @Delete(':contactId')
  remove(@CurrentAuth() auth: AuthContext, @Param('contactId') contactId: string) {
    return this.contacts.remove(auth, contactId)
  }
}
