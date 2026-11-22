// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'
import { PrismaService } from '../core/prisma.service.js'
import { rolePermissions } from './permissions.js'
import type { Role, Permission } from './types.js'

export const SESSION_COOKIE = 'aio_session'

/** Klucz metadanych + dekorator @Public() — zdejmuje wymóg sesji z konkretnej trasy/kontrolera. */
export const IS_PUBLIC_KEY = 'is_public_route'
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)

export interface AuthedRequest extends Request {
  auth?: { tenantId: string; userId: string; role: Role; permissions: Permission[] }
}

/**
 * Strażnik sesji multi-tenant. Wczytuje cookie sesji, weryfikuje ważność,
 * buduje AuthContext (tenant + user + role + uprawnienia) i wpina go do żądania.
 *
 * Rejestrowany GLOBALNIE jako APP_GUARD (secure-by-default): każda trasa wymaga sesji,
 * o ile nie oznaczono jej @Public(). Dzięki temu NOWY kontroler jest domyślnie chroniony
 * (naprawa R4 'nowy kontroler = publiczny'). Cache'uje wynik w req.auth, więc gdy kontroler
 * dodatkowo deklaruje @UseGuards(AuthGuard), nie dubluje zapytań do bazy.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    // Trasy @Public() (login, rejestracja, webhooki Meta, health) — bez wymogu sesji.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ])
    if (isPublic) return true

    const req = ctx.switchToHttp().getRequest<AuthedRequest>()
    // Już uwierzytelnione przez guard globalny — nie powtarzaj zapytań (guard per-kontroler).
    if (req.auth) return true

    const sid = req.cookies?.[SESSION_COOKIE]
    if (!sid) throw new UnauthorizedException({ error: 'unauthenticated' })

    const sess = await this.prisma.session.findUnique({ where: { id: sid } })
    if (!sess || sess.expiresAt < new Date()) {
      if (sess) await this.prisma.session.delete({ where: { id: sid } }).catch(() => {})
      throw new UnauthorizedException({ error: 'session_expired' })
    }
    const user = await this.prisma.user.findUnique({ where: { id: sess.userId } })
    if (!user) throw new UnauthorizedException({ error: 'no_user' })

    const role = user.role as Role
    req.auth = { tenantId: user.tenantId, userId: user.id, role, permissions: rolePermissions(role) }
    return true
  }
}
