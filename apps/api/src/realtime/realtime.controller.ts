// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'
import { AuthGuard } from '../tenancy/auth.guard.js'
import { CurrentAuth } from '../tenancy/current-auth.decorator.js'
import type { AuthContext } from '../tenancy/types.js'
import { NotificationsService } from './notifications.service.js'
import { SseRegistry, type SseConnection } from './sse.registry.js'

/** Odstęp keep-alive (ping) podtrzymujący połączenie SSE przez proxy/idle-timeouty. */
const KEEPALIVE_MS = 25_000

/**
 * RealtimeController — strumień SSE + REST powiadomień.
 *
 * GET  /api/realtime/stream      — otwiera długotrwałe połączenie SSE per użytkownik.
 * GET  /api/notifications        — lista powiadomień.
 * POST /api/notifications/:id/read     — oznacz jedno jako przeczytane.
 * POST /api/notifications/read-all      — oznacz wszystkie jako przeczytane.
 *
 * Wszystko za globalnym AuthGuard, scopowane przez @CurrentAuth() (multi-tenant).
 */
@Controller()
@UseGuards(AuthGuard)
export class RealtimeController {
  constructor(
    private readonly sse: SseRegistry,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Otwiera strumień SSE. Wypisuje nagłówki text/event-stream, rejestruje połączenie,
   * pinguje co KEEPALIVE_MS i sprząta wszystko na zamknięciu żądania.
   *
   * Używamy @Res() (tryb ręczny) — Nest NIE serializuje odpowiedzi; my piszemy strumień.
   */
  @Get('realtime/stream')
  stream(@CurrentAuth() auth: AuthContext, @Req() req: Request, @Res() res: Response): void {
    res.statusCode = 200
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    // Wyłącz buforowanie po stronie nginx (gdyby pośredniczył).
    res.setHeader('X-Accel-Buffering', 'no')
    // Natychmiast wyślij nagłówki, by klient (EventSource) uznał połączenie za otwarte.
    res.flushHeaders?.()

    const conn: SseConnection = this.sse.add(auth.tenantId, auth.userId, res)

    // Wstępne zdarzenie powitalne — potwierdza gotowość strumienia.
    res.write('event: ready\n')
    res.write(`data: ${JSON.stringify({ ok: true })}\n\n`)

    const timer = setInterval(() => {
      this.sse.ping(conn)
    }, KEEPALIVE_MS)
    // Nie blokuj zamknięcia procesu tym interwałem.
    timer.unref?.()

    const cleanup = () => {
      clearInterval(timer)
      this.sse.remove(conn)
    }
    req.on('close', cleanup)
    res.on('error', cleanup)
  }

  // ---------- REST powiadomień ----------

  @Get('notifications')
  list(@CurrentAuth() auth: AuthContext, @Req() req: Request) {
    return this.notifications.list(auth, req.query)
  }

  @Post('notifications/:id/read')
  markRead(@CurrentAuth() auth: AuthContext, @Param('id') id: string) {
    return this.notifications.markRead(auth, id)
  }

  @Post('notifications/read-all')
  markAllRead(@CurrentAuth() auth: AuthContext, @Body() _body: unknown) {
    return this.notifications.markAllRead(auth)
  }
}
