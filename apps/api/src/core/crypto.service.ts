// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable } from '@nestjs/common'
import crypto from 'node:crypto'
import { AppConfig } from './config.service.js'

/**
 * Prymitywy kryptograficzne (przeniesione z danaco-mail, potwierdzone w audycie jako poprawne).
 * AES-256-GCM dla sekretów kont, scrypt dla haseł/PIN. Dodano AAD wiążące ciphertext z tenantem.
 */
@Injectable()
export class CryptoService {
  private readonly ALG = 'aes-256-gcm'
  constructor(private readonly cfg: AppConfig) {}

  /** AES-256-GCM -> base64(iv|tag|ct). aad (np. tenantId) wiąże ciphertext z kontekstem. */
  encryptSecret(plain: string, aad?: string): string {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv(this.ALG, this.cfg.encKey, iv)
    if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'))
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    const tag = cipher.getAuthTag()
    return Buffer.concat([iv, tag, ct]).toString('base64')
  }

  decryptSecret(enc: string, aad?: string): string {
    const raw = Buffer.from(enc, 'base64')
    const iv = raw.subarray(0, 12)
    const tag = raw.subarray(12, 28)
    const ct = raw.subarray(28)
    const decipher = crypto.createDecipheriv(this.ALG, this.cfg.encKey, iv)
    if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'))
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8')
  }

  hashSecret(secret: string): string {
    const salt = crypto.randomBytes(16)
    const N = 16384, r = 8, p = 1
    const hash = crypto.scryptSync(secret, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 })
    return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`
  }

  verifySecret(secret: string, stored: string): boolean {
    try {
      const [scheme, N, r, p, saltHex, hashHex] = stored.split('$')
      if (scheme !== 'scrypt') return false
      // walidacja zakresu parametrów (audyt: ochrona przed DoS przy zatrutym hashu)
      const n = +N, rr = +r, pp = +p
      if (n > 1 << 20 || rr > 32 || pp > 16) return false
      const expected = Buffer.from(hashHex, 'hex')
      const hash = crypto.scryptSync(secret, Buffer.from(saltHex, 'hex'), expected.length, { N: n, r: rr, p: pp, maxmem: 64 * 1024 * 1024 })
      return crypto.timingSafeEqual(hash, expected)
    } catch {
      return false
    }
  }

  randomToken(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('base64url')
  }

  uuid(): string {
    return crypto.randomUUID()
  }
}
