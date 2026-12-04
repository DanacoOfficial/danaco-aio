// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi } from 'vitest'
import { AuthGuard } from './auth.guard.js'

/** Minimalny ExecutionContext (HTTP) zwracający podane żądanie. */
function ctxFor(req: any) {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => () => {},
    getClass: () => class {},
  } as any
}

function makeGuard(opts: {
  isPublic?: boolean
  session?: any
  user?: any
}) {
  const reflector = { getAllAndOverride: vi.fn().mockReturnValue(opts.isPublic ?? false) } as any
  const prisma = {
    session: {
      findUnique: vi.fn().mockResolvedValue(opts.session ?? null),
      delete: vi.fn().mockResolvedValue(undefined),
    },
    user: { findUnique: vi.fn().mockResolvedValue(opts.user ?? null) },
  } as any
  return { guard: new AuthGuard(prisma, reflector), prisma, reflector }
}

describe('AuthGuard (globalny, secure-by-default)', () => {
  it('@Public() -> przepuszcza bez sesji i BEZ zapytań do bazy', async () => {
    const { guard, prisma } = makeGuard({ isPublic: true })
    const req: any = { cookies: {} }
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true)
    expect(prisma.session.findUnique).not.toHaveBeenCalled()
  })

  it('req.auth już ustawione (guard globalny) -> nie dubluje zapytań', async () => {
    const { guard, prisma } = makeGuard({})
    const req: any = { cookies: { aio_session: 's1' }, auth: { tenantId: 't1', userId: 'u1' } }
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true)
    expect(prisma.session.findUnique).not.toHaveBeenCalled()
  })

  it('brak cookie sesji -> 401 unauthenticated', async () => {
    const { guard } = makeGuard({})
    await expect(guard.canActivate(ctxFor({ cookies: {} }))).rejects.toMatchObject({
      response: { error: 'unauthenticated' },
    })
  })

  it('sesja wygasła -> 401 session_expired', async () => {
    const { guard } = makeGuard({ session: { id: 's1', userId: 'u1', expiresAt: new Date(0) } })
    await expect(
      guard.canActivate(ctxFor({ cookies: { aio_session: 's1' } })),
    ).rejects.toMatchObject({ response: { error: 'session_expired' } })
  })

  it('ważna sesja + user -> ustawia req.auth (tenant z usera) i przepuszcza', async () => {
    const future = new Date(Date.now() + 3600_000)
    const { guard } = makeGuard({
      session: { id: 's1', userId: 'u1', expiresAt: future },
      user: { id: 'u1', tenantId: 't1', role: 'owner' },
    })
    const req: any = { cookies: { aio_session: 's1' } }
    await expect(guard.canActivate(ctxFor(req))).resolves.toBe(true)
    expect(req.auth).toMatchObject({ tenantId: 't1', userId: 'u1', role: 'owner' })
    expect(Array.isArray(req.auth.permissions)).toBe(true)
  })
})
