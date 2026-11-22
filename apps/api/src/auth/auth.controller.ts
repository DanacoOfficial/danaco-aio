// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { AuthService } from './auth.service.js'
import { WebauthnService } from './webauthn.service.js'
import { AuthGuard, Public } from '../tenancy/auth.guard.js'
import { CurrentAuth } from '../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../tenancy/types.js'
import { RateLimit, RateLimitGuard } from './rate-limit.guard.js'

// Ostrzejszy limit dla logowania (brute-force): 10 prób / 15 min.
const LOGIN_LIMIT = { windowMs: 15 * 60 * 1000, max: 10 }
// Łagodniejszy limit dla rejestracji: 20 / godz.
const REGISTER_LIMIT = { windowMs: 60 * 60 * 1000, max: 20 }

/**
 * Kontroler tożsamości (multi-tenant). Trasy publiczne (register/login/pin-login/webauthn login)
 * oraz chronione AuthGuardem (pin set/delete, me, webauthn register, logout).
 * Sesje ustawiane przez SessionService (cookie). RateLimitGuard egzekwuje @RateLimit.
 */
@Controller('auth')
@UseGuards(RateLimitGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly webauthn: WebauthnService,
  ) {}

  @Public()
  @Get('ping')
  ping() {
    return { module: 'auth', ok: true }
  }

  // ---- rejestracja / logowanie (trasy publiczne — bez sesji) ----

  @Public()
  @Post('register')
  @RateLimit(REGISTER_LIMIT)
  register(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.auth.register(req, res, body)
  }

  @Public()
  @Post('login')
  @RateLimit(LOGIN_LIMIT)
  login(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.auth.login(req, res, body)
  }

  @Public()
  @Post('logout')
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(req, res)
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentAuth() auth: AuthContext) {
    return this.auth.me(auth)
  }

  // ---- PIN ----

  @Post('pin')
  @UseGuards(AuthGuard)
  setPin(@Req() req: Request, @CurrentAuth() auth: AuthContext, @Body() body: unknown) {
    return this.auth.setPin(req, auth, body)
  }

  @Delete('pin')
  @UseGuards(AuthGuard)
  removePin(@Req() req: Request, @CurrentAuth() auth: AuthContext) {
    return this.auth.removePin(req, auth)
  }

  @Public()
  @Post('pin-login')
  @RateLimit(LOGIN_LIMIT)
  pinLogin(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.auth.pinLogin(req, res, body)
  }

  // ---- WebAuthn: rejestracja passkey (za AuthGuard) ----

  @Post('webauthn/register/options')
  @UseGuards(AuthGuard)
  async waRegisterOptions(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentAuth() auth: AuthContext,
  ) {
    const me = await this.auth.me(auth)
    return this.webauthn.registerOptions(
      req,
      res,
      auth.userId,
      auth.tenantId,
      me.email,
      me.displayName,
    )
  }

  @Post('webauthn/register/verify')
  @UseGuards(AuthGuard)
  waRegisterVerify(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @CurrentAuth() auth: AuthContext,
    @Body() body: unknown,
  ) {
    return this.webauthn.registerVerify(req, res, auth.userId, auth.tenantId, body)
  }

  @Get('webauthn/credentials')
  @UseGuards(AuthGuard)
  waCredentials(@CurrentAuth() auth: AuthContext) {
    return this.webauthn.listCredentials(auth.userId, auth.tenantId)
  }

  // ---- WebAuthn: logowanie passkey (discoverable, publiczne) ----

  @Public()
  @Post('webauthn/login/options')
  @RateLimit(LOGIN_LIMIT)
  waLoginOptions(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.webauthn.loginOptions(req, res)
  }

  @Public()
  @Post('webauthn/login/verify')
  @RateLimit(LOGIN_LIMIT)
  waLoginVerify(@Req() req: Request, @Res({ passthrough: true }) res: Response, @Body() body: unknown) {
    return this.webauthn.loginVerify(req, res, body)
  }
}
