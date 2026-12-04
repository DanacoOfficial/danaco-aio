// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common'
import type { Request, Response } from 'express'
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server'
import { PrismaService } from '../core/prisma.service.js'
import { CryptoService } from '../core/crypto.service.js'
import { AppConfig } from '../core/config.service.js'
import { SessionService } from './session.service.js'

/** Cookie przechowujące id wyzwania WebAuthn (krótki TTL). */
const WA_COOKIE = 'aio_wa'
const CHALLENGE_TTL_MS = 5 * 60 * 1000

/**
 * WebAuthn / passkeys (multi-tenant). RP/origin pochodzą z AppConfig.rpForHost(host).
 * userVerification 'required'. Wyzwania trzymane w tabeli WebauthnChallenge (TTL 5 min) + cookie.
 */
@Injectable()
export class WebauthnService {
  private readonly logger = new Logger(WebauthnService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly cfg: AppConfig,
    private readonly sessions: SessionService,
  ) {}

  // ---- wyzwania ----

  private async putChallenge(
    res: Response,
    kind: 'reg' | 'auth',
    challenge: string,
    userId?: string,
    tenantId?: string,
  ) {
    const id = this.crypto.randomToken(18)
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS)
    await this.prisma.webauthnChallenge.create({
      data: { id, userId: userId ?? null, tenantId: tenantId ?? null, challenge, kind, expiresAt },
    })
    res.cookie(WA_COOKIE, id, {
      httpOnly: true,
      secure: this.cfg.isProd,
      sameSite: 'lax',
      maxAge: CHALLENGE_TTL_MS,
      path: '/',
    })
  }

  private async takeChallenge(req: Request, res: Response, kind: 'reg' | 'auth') {
    const id = req.cookies?.[WA_COOKIE]
    res.clearCookie(WA_COOKIE, { path: '/' })
    if (!id) return null
    const row = await this.prisma.webauthnChallenge.findUnique({ where: { id } })
    if (row) await this.prisma.webauthnChallenge.delete({ where: { id } }).catch(() => {})
    if (!row || row.kind !== kind || row.expiresAt < new Date()) return null
    return row
  }

  // ---- rejestracja passkey (wymaga zalogowania) ----

  async registerOptions(req: Request, res: Response, userId: string, tenantId: string, email: string, displayName: string) {
    const rp = this.cfg.rpForHost(req.headers.host)
    const creds = await this.prisma.webauthnCredential.findMany({
      where: { userId, tenantId },
      select: { id: true, transports: true },
    })
    const options = await generateRegistrationOptions({
      rpName: this.cfg.rpName,
      rpID: rp.rpID,
      userID: new Uint8Array(Buffer.from(userId)),
      userName: email,
      userDisplayName: displayName || email,
      attestationType: 'none',
      excludeCredentials: creds.map((c) => ({
        id: c.id,
        transports: c.transports ? (JSON.parse(c.transports) as any) : undefined,
      })),
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
    })
    await this.putChallenge(res, 'reg', options.challenge, userId, tenantId)
    return options
  }

  async registerVerify(req: Request, res: Response, userId: string, tenantId: string, body: any) {
    const rp = this.cfg.rpForHost(req.headers.host)
    const ch = await this.takeChallenge(req, res, 'reg')
    if (!ch || ch.userId !== userId) throw new BadRequestException({ error: 'no_challenge' })

    let v
    try {
      v = await verifyRegistrationResponse({
        response: body?.credential ?? body,
        expectedChallenge: ch.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
      })
    } catch (e) {
      this.logger.warn(`Weryfikacja rejestracji passkey nieudana: ${(e as Error)?.message}`)
      throw new BadRequestException({ error: 'verify_failed' })
    }
    if (!v.verified || !v.registrationInfo) throw new BadRequestException({ error: 'not_verified' })

    const c = v.registrationInfo.credential
    const deviceName = String(body?.deviceName || 'Passkey').slice(0, 60)
    await this.prisma.webauthnCredential.upsert({
      where: { id: c.id },
      create: {
        id: c.id,
        userId,
        tenantId,
        publicKey: Buffer.from(c.publicKey),
        counter: c.counter || 0,
        transports: JSON.stringify(c.transports || []),
        deviceName,
      },
      update: {
        userId,
        tenantId,
        publicKey: Buffer.from(c.publicKey),
        counter: c.counter || 0,
        transports: JSON.stringify(c.transports || []),
        deviceName,
      },
    })
    return { ok: true }
  }

  /** Lista passkeyy użytkownika (bez kluczy publicznych). */
  async listCredentials(userId: string, tenantId: string) {
    const rows = await this.prisma.webauthnCredential.findMany({
      where: { userId, tenantId },
      select: { id: true, deviceName: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    })
    return { credentials: rows }
  }

  // ---- logowanie passkey (discoverable / usernameless) ----

  async loginOptions(req: Request, res: Response) {
    const rp = this.cfg.rpForHost(req.headers.host)
    const options = await generateAuthenticationOptions({ rpID: rp.rpID, userVerification: 'required' })
    await this.putChallenge(res, 'auth', options.challenge)
    return options
  }

  async loginVerify(req: Request, res: Response, body: any) {
    const rp = this.cfg.rpForHost(req.headers.host)
    const ch = await this.takeChallenge(req, res, 'auth')
    if (!ch) throw new BadRequestException({ error: 'no_challenge' })

    const response = body?.credential ?? body
    const cred = await this.prisma.webauthnCredential.findUnique({ where: { id: response?.id } })
    if (!cred) throw new UnauthorizedException({ error: 'unknown_credential' })

    let v
    try {
      v = await verifyAuthenticationResponse({
        response,
        expectedChallenge: ch.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
        requireUserVerification: true,
        credential: {
          id: cred.id,
          publicKey: new Uint8Array(cred.publicKey),
          counter: cred.counter,
          transports: cred.transports ? (JSON.parse(cred.transports) as any) : undefined,
        },
      })
    } catch (e) {
      this.logger.warn(`Weryfikacja logowania passkey nieudana: ${(e as Error)?.message}`)
      throw new BadRequestException({ error: 'verify_failed' })
    }
    if (!v.verified) throw new UnauthorizedException({ error: 'not_verified' })

    await this.prisma.webauthnCredential.update({
      where: { id: cred.id },
      data: { counter: v.authenticationInfo.newCounter },
    })

    const user = await this.prisma.user.findUnique({ where: { id: cred.userId } })
    if (!user) throw new UnauthorizedException({ error: 'no_user' })

    await this.sessions.issue(res, user.id, user.tenantId, req.headers['user-agent'])
    return {
      ok: true,
      user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role },
    }
  }
}
