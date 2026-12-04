// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata, CanActivate, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { AuthedRequest } from './auth.guard.js'
import type { AuthContext, Permission } from './types.js'

/** @CurrentAuth() — wstrzykuje kontekst tenanta/użytkownika do handlera. */
export const CurrentAuth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>()
  if (!req.auth) throw new ForbiddenException({ error: 'no_auth_context' })
  return req.auth
})

/** @RequirePermissions('mail.send') — deklaratywne wymagania uprawnień. */
export const PERMS_KEY = 'required_permissions'
export const RequirePermissions = (...perms: Permission[]) => SetMetadata(PERMS_KEY, perms)

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMS_KEY, [ctx.getHandler(), ctx.getClass()]) || []
    if (!required.length) return true
    const req = ctx.switchToHttp().getRequest<AuthedRequest>()
    const have = new Set(req.auth?.permissions || [])
    if (!required.every((p) => have.has(p))) throw new ForbiddenException({ error: 'insufficient_permissions' })
    return true
  }
}
