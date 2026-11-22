// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { Request } from 'express'

export interface RateLimitOpts {
  /** Okno czasowe w ms. */
  windowMs: number
  /** Maksymalna liczba żądań w oknie. */
  max: number
}

export const RATE_LIMIT_KEY = 'rate_limit_opts'

/**
 * @RateLimit({windowMs, max}) — deklaratywny limit dla handlera.
 * Oddzielamy ostrzejszy limit dla login/pin-login (audyt: ochrona przed brute-force).
 */
export const RateLimit = (opts: RateLimitOpts) => SetMetadata(RATE_LIMIT_KEY, opts)

interface Bucket {
  count: number
  resetAt: number
}

/**
 * Lekki rate limiter w pamięci procesu (bez nowych zależności — @nestjs/throttler niedostępny).
 * Klucz = IP klienta + nazwa handlera. Dla prostego monolitu wystarczający;
 * przy skalowaniu poziomym docelowo do przeniesienia na Redis.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name)
  private readonly buckets = new Map<string, Bucket>()
  private lastSweep = Date.now()

  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const opts = this.reflector.getAllAndOverride<RateLimitOpts | undefined>(RATE_LIMIT_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ])
    if (!opts) return true

    const req = ctx.switchToHttp().getRequest<Request>()
    const ip = this.clientIp(req)
    const key = `${ctx.getClass().name}.${ctx.getHandler().name}:${ip}`
    const now = Date.now()

    this.sweep(now)

    let b = this.buckets.get(key)
    if (!b || b.resetAt <= now) {
      b = { count: 0, resetAt: now + opts.windowMs }
      this.buckets.set(key, b)
    }
    b.count += 1

    if (b.count > opts.max) {
      const retryAfter = Math.ceil((b.resetAt - now) / 1000)
      this.logger.warn(`Limit zapytan przekroczony: ${key} (retry ${retryAfter}s)`)
      throw new HttpException(
        { error: 'rate_limited', detail: { retryAfter } },
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
    return true
  }

  private clientIp(req: Request): string {
    // 'trust proxy' jest ustawione w main.ts, więc req.ip uwzględnia X-Forwarded-For.
    return req.ip || req.socket?.remoteAddress || 'unknown'
  }

  /** Okresowe czyszczenie wygasłych kubełków (co najwyżej raz na minutę). */
  private sweep(now: number) {
    if (now - this.lastSweep < 60_000) return
    this.lastSweep = now
    for (const [k, b] of this.buckets) {
      if (b.resetAt <= now) this.buckets.delete(k)
    }
  }
}
