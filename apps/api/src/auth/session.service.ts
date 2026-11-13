import { Injectable, Logger } from '@nestjs/common'
import type { Response } from 'express'
import { PrismaService } from '../core/prisma.service.js'
import { CryptoService } from '../core/crypto.service.js'
import { AppConfig } from '../core/config.service.js'
import { SESSION_COOKIE } from '../tenancy/auth.guard.js'

/** TTL sesji: 30 dni (jak w danaco-mail). */
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30

/**
 * Zarządzanie sesjami multi-tenant. Rekord Session ma id = randomToken(32),
 * przechowuje tenantId + userId. Cookie httpOnly/secure(isProd)/sameSite=lax.
 */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly cfg: AppConfig,
  ) {}

  /** Tworzy rekord sesji dla użytkownika i zwraca {id, expiresAt}. */
  async create(userId: string, tenantId: string, userAgent?: string) {
    const id = this.crypto.randomToken(32)
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
    await this.prisma.session.create({
      data: {
        id,
        userId,
        tenantId,
        expiresAt,
        userAgent: (userAgent || '').slice(0, 255),
      },
    })
    return { id, expiresAt }
  }

  /** Ustawia cookie sesji w odpowiedzi. */
  setCookie(res: Response, id: string, expires: Date) {
    res.cookie(SESSION_COOKIE, id, {
      httpOnly: true,
      secure: this.cfg.isProd,
      sameSite: 'lax',
      expires,
      path: '/',
      ...(this.cfg.cookieDomain ? { domain: this.cfg.cookieDomain } : {}),
    })
  }

  /** Wystawia sesję (rekord + cookie) — wspólne dla register/login/pin-login/webauthn. */
  async issue(res: Response, userId: string, tenantId: string, userAgent?: string) {
    const s = await this.create(userId, tenantId, userAgent)
    this.setCookie(res, s.id, s.expiresAt)
    return s
  }

  /** Usuwa pojedynczą sesję i czyści cookie (logout). */
  async destroy(res: Response, id?: string) {
    if (id) {
      await this.prisma.session.delete({ where: { id } }).catch(() => {})
    }
    res.clearCookie(SESSION_COOKIE, { path: '/', ...(this.cfg.cookieDomain ? { domain: this.cfg.cookieDomain } : {}) })
  }

  /**
   * Unieważnia WSZYSTKIE sesje użytkownika z wyjątkiem opcjonalnie wskazanej (keepSessionId).
   * Ustalenie audytu o unieważnianiu sesji: po zmianie hasła/PIN/usunięciu passkey wymuszamy ponowne logowanie na innych urządzeniach.
   */
  async invalidateAll(userId: string, keepSessionId?: string) {
    const res = await this.prisma.session.deleteMany({
      where: { userId, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
    })
    this.logger.log(`Uniewazniono ${res.count} sesji uzytkownika ${userId}`)
    return res.count
  }
}
