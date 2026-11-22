// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable } from '@nestjs/common'
import crypto from 'node:crypto'

/**
 * Konfiguracja platformy + sekrety. ENC_KEY/SESSION_SECRET MUSZĄ pochodzić ze środowiska
 * (sekret-store / systemd LoadCredential) — w przeciwieństwie do dawnego danaco-mail
 * NIE generujemy ich na dysk obok bazy (lekcja z audytu: K-1).
 */
@Injectable()
export class AppConfig {
  readonly env = process.env.NODE_ENV || 'development'
  readonly isProd = (process.env.NODE_ENV || 'development') === 'production'
  readonly port = parseInt(process.env.PORT || '8091', 10)
  readonly appOrigin = process.env.APP_ORIGIN || 'http://localhost:5174'
  readonly version = process.env.APP_VERSION || '0.1.0'

  readonly databaseUrl = process.env.DATABASE_URL || ''
  readonly redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379'

  readonly rpID = process.env.RP_ID || 'localhost'
  readonly rpName = process.env.RP_NAME || 'Danaco AiO'
  readonly allowedHosts = (process.env.APP_HOSTS || 'localhost')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)

  readonly sessionSecret = this.requireSecret('SESSION_SECRET')
  readonly encKey = Buffer.from(this.requireSecret('ENC_KEY'), 'hex')

  private requireSecret(name: string): string {
    const v = process.env[name]
    if (!v || v.startsWith('CHANGEME')) {
      if (this.isProd) {
        throw new Error(`[config] brak wymaganego sekretu ${name} w środowisku (produkcja)`)
      }
      // Dev: efemeryczny sekret w pamięci (NIE zapisywany), ostrzeżenie.
      const tmp = crypto.randomBytes(32).toString('hex')
      // eslint-disable-next-line no-console
      console.warn(`[config] ${name} nieustawiony — generuję efemeryczny (tylko DEV).`)
      return tmp
    }
    return v
  }

  /** Domena cookie sesji (SSO cross-subdomena, np. '.danaco-core.pl'); undefined = host-only. */
  readonly cookieDomain = process.env.COOKIE_DOMAIN || undefined

  /**
   * WebAuthn RP/origin per host. RP ID = zarejestrowalna domena nadrzedna (RP_ID, np.
   * 'danaco-core.pl'), dzieki czemu passkey zarejestrowany na admin.* dziala tez na aio.*.
   * Origin to faktyczny host zadania.
   */
  rpForHost(host?: string): { rpID: string; origin: string } {
    const h = (host || '').split(':')[0].toLowerCase()
    if (h === 'localhost' || h === '127.0.0.1') return { rpID: 'localhost', origin: this.appOrigin }
    if (this.allowedHosts.includes(h)) return { rpID: this.rpID, origin: 'https://' + h }
    return { rpID: this.rpID, origin: this.appOrigin }
  }
}
