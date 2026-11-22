// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect } from 'vitest'
import { CryptoService } from './crypto.service.js'
import { AppConfig } from './config.service.js'

function makeCrypto(): CryptoService {
  const cfg = Object.create(AppConfig.prototype) as AppConfig
  // 32-bajtowy klucz testowy
  ;(cfg as any).encKey = Buffer.alloc(32, 7)
  return new CryptoService(cfg)
}

describe('CryptoService', () => {
  const c = makeCrypto()

  it('AES-256-GCM: szyfruje i deszyfruje w obie strony', () => {
    const enc = c.encryptSecret('tajne-hasło-IMAP')
    expect(enc).not.toContain('tajne')
    expect(c.decryptSecret(enc)).toBe('tajne-hasło-IMAP')
  })

  it('AAD wiąże ciphertext z kontekstem (tenant)', () => {
    const enc = c.encryptSecret('x', 'tenant-A')
    expect(c.decryptSecret(enc, 'tenant-A')).toBe('x')
    expect(() => c.decryptSecret(enc, 'tenant-B')).toThrow()
  })

  it('scrypt: hash + weryfikacja', () => {
    const h = c.hashSecret('PIN1234')
    expect(c.verifySecret('PIN1234', h)).toBe(true)
    expect(c.verifySecret('zła', h)).toBe(false)
  })

  it('odrzuca zatrute parametry scrypt (ochrona DoS)', () => {
    const poisoned = 'scrypt$1073741824$64$32$aa$bb'
    expect(c.verifySecret('x', poisoned)).toBe(false)
  })
})
