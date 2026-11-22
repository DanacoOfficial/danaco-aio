// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { PrismaService } from '../core/prisma.service.js'
import { CryptoService } from '../core/crypto.service.js'
import { SessionService } from './session.service.js'
import type { AuthContext, Role } from '../tenancy/types.js'
import { rolePermissions } from '../tenancy/permissions.js'
import { SESSION_COOKIE } from '../tenancy/auth.guard.js'
import {
  registerSchema,
  loginSchema,
  pinSetSchema,
  pinLoginSchema,
  slugify,
} from './dto.js'

interface PublicUser {
  id: string
  email: string
  displayName: string
  role: string
}

/**
 * Logika tożsamości multi-tenant: rejestracja organizacji + OWNER, logowanie hasłem/PIN,
 * zarządzanie PIN, sesje. WebAuthn obsługuje WebauthnService (wstrzykiwany w kontrolerze).
 *
 * Każde zapytanie domenowe scopowane po tenantId tam, gdzie to ma sens; login po globalnie
 * unikalnym email. Globalna unikalność email wymuszana w BAZIE (User.email @unique) — login
 * używa findUnique, więc nie da się trafić w arbitralnego usera obcego tenanta (R2).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly sessions: SessionService,
  ) {}

  private toPublic(u: { id: string; email: string; displayName: string; role: string }): PublicUser {
    return { id: u.id, email: u.email, displayName: u.displayName, role: u.role }
  }

  /** Generuje slug tenanta unikalny globalnie (dokleja sufiks przy kolizji). */
  private async uniqueSlug(orgName: string): Promise<string> {
    const base = slugify(orgName)
    let candidate = base
    for (let i = 0; i < 50; i++) {
      const exists = await this.prisma.tenant.findUnique({ where: { slug: candidate } })
      if (!exists) return candidate
      const suffix = this.crypto.randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)
      candidate = `${base}-${suffix || i}`
    }
    // ostateczny fallback — slug + uuid
    return `${base}-${this.crypto.uuid().slice(0, 8)}`
  }

  /**
   * Rejestracja: tworzy NOWĄ organizację (Tenant) + użytkownika OWNER + sesję.
   * Email znormalizowany (lowercase), globalnie unikalny.
   */
  async register(req: Request, res: Response, body: unknown): Promise<{ ok: true; user: PublicUser }> {
    const p = registerSchema.safeParse(body)
    if (!p.success) throw new BadRequestException({ error: 'invalid' })

    const email = p.data.email.toLowerCase()
    const displayName = p.data.displayName || email.split('@')[0]

    // Wczesne, czytelne odrzucenie zajętego email (UX). Twardą gwarancję daje
    // unikalny indeks w bazie — łapiemy P2002 niżej, żeby domknąć wyścig.
    const taken = await this.prisma.user.findUnique({ where: { email } })
    if (taken) throw new ConflictException({ error: 'email_taken' })

    const slug = await this.uniqueSlug(p.data.orgName)
    const passwordHash = this.crypto.hashSecret(p.data.password)

    // tworzymy tenant + ownera w jednej transakcji (atomowość)
    let user
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: { name: p.data.orgName.slice(0, 120), slug },
        })
        return tx.user.create({
          data: {
            tenantId: tenant.id,
            email,
            displayName: displayName.slice(0, 120),
            role: 'owner',
            passwordHash,
          },
        })
      })
    } catch (err) {
      // P2002 = naruszenie unikalności (email zajęty między check a insert — wyścig).
      if ((err as { code?: string }).code === 'P2002') {
        throw new ConflictException({ error: 'email_taken' })
      }
      throw err
    }

    await this.sessions.issue(res, user.id, user.tenantId, req.headers['user-agent'])
    this.logger.log(`Zarejestrowano organizacje ${slug} + ownera ${user.id}`)
    return { ok: true, user: this.toPublic(user) }
  }

  /** Logowanie hasłem. Email globalnie unikalny (DB) -> findUnique, deterministyczne (R2). */
  async login(req: Request, res: Response, body: unknown): Promise<{ ok: true; user: PublicUser }> {
    const p = loginSchema.safeParse(body)
    if (!p.success) throw new BadRequestException({ error: 'invalid' })

    const user = await this.prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } })
    if (!user || !user.passwordHash || !this.crypto.verifySecret(p.data.password, user.passwordHash)) {
      throw new UnauthorizedException({ error: 'bad_credentials' })
    }

    await this.sessions.issue(res, user.id, user.tenantId, req.headers['user-agent'])
    return { ok: true, user: this.toPublic(user) }
  }

  /**
   * Ustawienie PIN (za AuthGuard). Po zmianie unieważniamy pozostałe sesje usera (audyt W-2),
   * zostawiając bieżącą.
   */
  async setPin(req: Request, auth: AuthContext, body: unknown): Promise<{ ok: true }> {
    const p = pinSetSchema.safeParse(body)
    if (!p.success) throw new BadRequestException({ error: 'invalid_pin' })

    await this.prisma.user.update({
      where: { id: auth.userId },
      data: { pinHash: this.crypto.hashSecret(p.data.pin) },
    })
    await this.sessions.invalidateAll(auth.userId, this.currentSid(req))
    return { ok: true }
  }

  /** Usunięcie PIN (za AuthGuard) + unieważnienie pozostałych sesji. */
  async removePin(req: Request, auth: AuthContext): Promise<{ ok: true }> {
    await this.prisma.user.update({
      where: { id: auth.userId },
      data: { pinHash: null },
    })
    await this.sessions.invalidateAll(auth.userId, this.currentSid(req))
    return { ok: true }
  }

  /** Logowanie PIN-em (email + PIN). Email globalnie unikalny (DB) -> findUnique (R2). */
  async pinLogin(req: Request, res: Response, body: unknown): Promise<{ ok: true; user: PublicUser }> {
    const p = pinLoginSchema.safeParse(body)
    if (!p.success) throw new BadRequestException({ error: 'invalid' })

    const user = await this.prisma.user.findUnique({ where: { email: p.data.email.toLowerCase() } })
    if (!user || !user.pinHash || !this.crypto.verifySecret(p.data.pin, user.pinHash)) {
      throw new UnauthorizedException({ error: 'bad_pin' })
    }

    await this.sessions.issue(res, user.id, user.tenantId, req.headers['user-agent'])
    return { ok: true, user: this.toPublic(user) }
  }

  /** Wylogowanie — usuwa bieżącą sesję i cookie. */
  async logout(req: Request, res: Response): Promise<{ ok: true }> {
    await this.sessions.destroy(res, this.currentSid(req))
    return { ok: true }
  }

  /**
   * GET /me — PŁASKI profil oczekiwany przez front (useAuth.MeResponse):
   * id, tenantId, email, displayName, role, permissions, tenant, hasPin, passkeys.
   */
  async me(auth: AuthContext) {
    const user = await this.prisma.user.findFirst({
      where: { id: auth.userId, tenantId: auth.tenantId },
    })
    if (!user) throw new UnauthorizedException({ error: 'no_user' })

    const [tenant, passkeys] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: user.tenantId } }),
      this.prisma.webauthnCredential.count({ where: { userId: auth.userId, tenantId: auth.tenantId } }),
    ])

    return {
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      permissions: rolePermissions(user.role as Role),
      tenant: tenant ? { id: tenant.id, name: tenant.name, slug: tenant.slug } : undefined,
      hasPin: !!user.pinHash,
      passkeys,
    }
  }

  private currentSid(req: Request): string | undefined {
    return (req as any).cookies?.[SESSION_COOKIE]
  }
}
