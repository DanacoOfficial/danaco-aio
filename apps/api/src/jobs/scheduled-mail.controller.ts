import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common'
import { ScheduledMailService } from './scheduled-mail.service.js'
import { AuthGuard } from '../tenancy/auth.guard.js'
import { CurrentAuth, PermissionsGuard, RequirePermissions } from '../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../tenancy/types.js'

/**
 * ScheduledMailController — API wysyłki zaplanowanej (/api/mail/scheduled).
 *
 * Mieszka w JobsModule (nie MailModule), bo strona enqueue używa QueueService — trzymanie
 * tego w MailModule wymusiłoby import JobsModule i utworzyło cykl Jobs<->Mail. Routing Nest
 * jest globalny, więc ścieżka /mail/scheduled jest spójna z resztą API poczty.
 *
 * Za globalnym AuthGuardem (sesja) + PermissionsGuard (mail.send).
 */
@Controller('mail/scheduled')
@UseGuards(AuthGuard, PermissionsGuard)
@RequirePermissions('mail.send')
export class ScheduledMailController {
  constructor(private readonly svc: ScheduledMailService) {}

  /** Planuje wysyłkę { accountId, sendAt (ISO, przyszłość), message (sendSchema) }. */
  @Post()
  schedule(@CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.svc.schedule(auth, body)
  }

  /** Lista zaplanowanych wiadomości użytkownika. */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.svc.list(auth)
  }

  /** Anuluje zaplanowaną (pending) wysyłkę. */
  @Delete(':id')
  cancel(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.svc.cancel(auth, id)
  }
}
