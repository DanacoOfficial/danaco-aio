// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Module } from '@nestjs/common'
import { AuthController } from './auth.controller.js'
import { AuthService } from './auth.service.js'
import { SessionService } from './session.service.js'
import { WebauthnService } from './webauthn.service.js'
import { RateLimitGuard } from './rate-limit.guard.js'
import { AuthGuard } from '../tenancy/auth.guard.js'
import { PermissionsGuard } from '../tenancy/current-auth.decorator.js'

/**
 * Tożsamość i uwierzytelnianie (multi-tenant). Hasło (scrypt) / PIN / passkeys (WebAuthn).
 * Rejestracja org+OWNER, RBAC, sesje (SessionService), WebAuthn (WebauthnService).
 * Guardy (AuthGuard/PermissionsGuard) z warstwy tenancy rejestrujemy jako providery,
 * by były rozwiązywalne przez DI w handlerach @UseGuards.
 */
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionService,
    WebauthnService,
    RateLimitGuard,
    AuthGuard,
    PermissionsGuard,
  ],
  exports: [AuthService, SessionService],
})
export class AuthModule {}
