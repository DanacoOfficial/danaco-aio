// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import type { z } from 'zod'
import { AuthGuard } from '../../tenancy/auth.guard.js'
import { CurrentAuth, PermissionsGuard, RequirePermissions } from '../../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../../tenancy/types.js'
import { MailService } from './mail.service.js'
import {
  attachmentQuerySchema,
  bulkBaseSchema,
  bulkFlagSchema,
  bulkMoveSchema,
  deleteSchema,
  flagSchema,
  folderActionSchema,
  folderRenameSchema,
  folderSchema,
  listQuerySchema,
  messageQuerySchema,
  moveSchema,
} from './dto.js'

/**
 * MailController — cienki adapter HTTP nad MailService. Wszystkie trasy pod /api/mail,
 * za AuthGuard, scopowane przez @CurrentAuth().tenantId (izolacja multi-tenant).
 * Walidacja zapytań przez zod (parse w serwisie dla body, tutaj dla query).
 */
@Controller('mail')
@UseGuards(AuthGuard, PermissionsGuard)
export class MailController {
  constructor(private readonly mail: MailService) {}

  /** Walidacja zod -> przy błędzie spójny 400 (zamiast 500 z surowym ZodError). */
  private v<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
    const r = schema.safeParse(input)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  @Get('ping')
  ping() {
    return { module: 'mail', ok: true }
  }

  // ---------- presety (jawne, do podpowiedzi w UI) ----------
  @Get('presets')
  presets() {
    return this.mail.presets()
  }

  @Get('preset')
  preset(@Query('email') email = '') {
    return this.mail.presetFor(String(email))
  }

  // ---------- CRUD kont ----------
  @Get('accounts')
  @RequirePermissions('mail.read')
  listAccounts(@CurrentAuth() auth: AuthContext) {
    return this.mail.listAccounts(auth)
  }

  @Post('accounts')
  @RequirePermissions('mail.account.manage')
  createAccount(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.mail.createAccount(auth, body)
  }

  @Put('accounts/:accountId')
  @RequirePermissions('mail.account.manage')
  updateAccount(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    return this.mail.updateAccount(auth, accountId, body)
  }

  @Delete('accounts/:accountId')
  @RequirePermissions('mail.account.manage')
  deleteAccount(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string) {
    return this.mail.deleteAccount(auth, accountId)
  }

  // ---------- testy połączenia ----------
  @Post('accounts-test')
  @RequirePermissions('mail.account.manage')
  testAdHoc(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.mail.testAdHoc(auth, body)
  }

  @Post('accounts/:accountId/test')
  @RequirePermissions('mail.account.manage')
  testAccount(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string) {
    return this.mail.testAccount(auth, accountId)
  }

  // ---------- odczyt skrzynki ----------
  @Get(':accountId/folders')
  @RequirePermissions('mail.read')
  folders(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string) {
    return this.mail.folders(auth, accountId)
  }

  @Get(':accountId/messages')
  @RequirePermissions('mail.read')
  messages(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Query() query: unknown) {
    const q = this.v(listQuerySchema, query)
    return this.mail.messages(auth, accountId, q)
  }

  @Get(':accountId/message')
  @RequirePermissions('mail.read')
  message(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Query() query: unknown) {
    const q = this.v(messageQuerySchema, query)
    return this.mail.message(auth, accountId, q)
  }

  @Get(':accountId/attachment')
  @RequirePermissions('mail.read')
  async attachment(
    @CurrentAuth() auth: AuthContext,
    @Param('accountId') accountId: string,
    @Query() query: unknown,
    @Res() res: Response,
  ) {
    const q = this.v(attachmentQuerySchema, query)
    const att = await this.mail.attachment(auth, accountId, q)
    res.setHeader('Content-Type', att.contentType)
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(att.filename)}`)
    res.send(att.content)
  }

  // ---------- operacje na wiadomościach ----------
  @Post(':accountId/flag')
  @RequirePermissions('mail.read')
  flag(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(flagSchema, body)
    return this.mail.setFlag(auth, accountId, d.folder, d.uid, d.flag, d.value)
  }

  @Post(':accountId/move')
  @RequirePermissions('mail.read')
  move(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(moveSchema, body)
    return this.mail.move(auth, accountId, d.folder, d.uid, d.dest)
  }

  @Post(':accountId/delete')
  @RequirePermissions('mail.read')
  remove(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(deleteSchema, body)
    return this.mail.remove(auth, accountId, d.folder, d.uid)
  }

  // ---------- wysyłka / szkice ----------
  @Post(':accountId/send')
  @RequirePermissions('mail.send')
  send(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    return this.mail.send(auth, accountId, body)
  }

  @Post(':accountId/draft')
  @RequirePermissions('mail.send')
  draft(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    return this.mail.saveDraft(auth, accountId, body)
  }

  // ---------- zarządzanie folderami ----------
  @Post(':accountId/folders')
  @RequirePermissions('mail.account.manage')
  createFolder(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(folderSchema, body)
    return this.mail.createFolder(auth, accountId, d.path)
  }

  @Put(':accountId/folders')
  @RequirePermissions('mail.account.manage')
  renameFolder(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(folderRenameSchema, body)
    return this.mail.renameFolder(auth, accountId, d.path, d.newPath)
  }

  @Delete(':accountId/folders')
  @RequirePermissions('mail.account.manage')
  deleteFolder(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(folderSchema, body)
    return this.mail.deleteFolder(auth, accountId, d.path)
  }

  @Post(':accountId/folder/seen-all')
  @RequirePermissions('mail.read')
  seenAll(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(folderActionSchema, body)
    return this.mail.markAllSeen(auth, accountId, d.folder)
  }

  @Post(':accountId/folder/empty')
  @RequirePermissions('mail.account.manage')
  empty(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(folderActionSchema, body)
    return this.mail.emptyFolder(auth, accountId, d.folder)
  }

  // ---------- operacje masowe ----------
  @Post(':accountId/bulk/flag')
  @RequirePermissions('mail.read')
  bulkFlag(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(bulkFlagSchema, body)
    return this.mail.bulkFlag(auth, accountId, d.folder, d.uids, d.flag, d.value)
  }

  @Post(':accountId/bulk/move')
  @RequirePermissions('mail.read')
  bulkMove(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(bulkMoveSchema, body)
    return this.mail.bulkMove(auth, accountId, d.folder, d.uids, d.dest)
  }

  @Post(':accountId/bulk/delete')
  @RequirePermissions('mail.read')
  bulkDelete(@CurrentAuth() auth: AuthContext, @Param('accountId') accountId: string, @Body() body: unknown) {
    const d = this.v(bulkBaseSchema, body)
    return this.mail.bulkDelete(auth, accountId, d.folder, d.uids)
  }

  // ---------- preferencje ----------
  @Get('prefs')
  @RequirePermissions('mail.read')
  getPrefs(@CurrentAuth() auth: AuthContext) {
    return this.mail.getPrefs(auth)
  }

  @Put('prefs')
  @RequirePermissions('mail.read')
  setPrefs(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.mail.setPrefs(auth, body)
  }
}
