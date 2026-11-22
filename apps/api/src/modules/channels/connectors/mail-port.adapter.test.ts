// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi } from 'vitest'
import { MailServiceMailPortAdapter } from './mail-port.adapter.js'
import type { AuthContext } from '../../../tenancy/types.js'

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'owner', permissions: [] }

describe('MailServiceMailPortAdapter (MAIL_PORT -> MailService)', () => {
  it('mapuje adresy MailPortAddress[] na stringi-email i przekazuje treść do MailService.send', async () => {
    const send = vi.fn().mockResolvedValue({ messageId: '<id@x>', accepted: ['a@b.pl'], rejected: [] })
    const adapter = new MailServiceMailPortAdapter({ send } as any)

    const res = await adapter.send(auth, 'acc1', {
      to: [{ name: 'A', address: 'a@b.pl' }],
      cc: [{ address: 'c@b.pl' }],
      subject: 'Temat',
      text: 'tresc',
      inReplyTo: '<prev@x>',
      references: ['<r1@x>'],
    })

    expect(send).toHaveBeenCalledWith(
      auth,
      'acc1',
      expect.objectContaining({
        to: ['a@b.pl'],
        cc: ['c@b.pl'],
        subject: 'Temat',
        text: 'tresc',
        inReplyTo: '<prev@x>',
        references: ['<r1@x>'],
      }),
    )
    expect(res).toEqual({ messageId: '<id@x>', accepted: ['a@b.pl'], rejected: [] })
  })

  it('normalizuje accepted/rejected gdy SMTP zwraca obiekty adresów', async () => {
    const send = vi.fn().mockResolvedValue({ accepted: [{ address: 'a@b.pl' }], rejected: ['x@y.pl'] })
    const adapter = new MailServiceMailPortAdapter({ send } as any)
    const res = await adapter.send(auth, 'acc1', { to: [{ address: 'a@b.pl' }] })
    expect(res.accepted).toEqual(['a@b.pl'])
    expect(res.rejected).toEqual(['x@y.pl'])
  })
})
