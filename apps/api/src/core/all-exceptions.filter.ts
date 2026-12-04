// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { ExceptionFilter, Catch, ArgumentsHost, HttpException, Logger } from '@nestjs/common'
import type { Request, Response } from 'express'

/**
 * Globalny filtr błędów — spójny JSON {error, detail?} dla całego API.
 * Szczegóły logujemy po stronie serwera; do klienta NIE wypuszczamy surowych komunikatów
 * (lekcja z audytu: wyciek detail wspomagał SSRF/enumerację).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions')

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const res = ctx.getResponse<Response>()
    const req = ctx.getRequest<Request>()

    let status = 500
    let error = 'internal_error'
    let detail: unknown = undefined

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const body = exception.getResponse()
      if (typeof body === 'string') error = body
      else if (body && typeof body === 'object') {
        error = (body as any).error || (body as any).message || 'error'
        detail = (body as any).detail
      }
    }

    if (status >= 500) {
      this.logger.error(`${req.method} ${req.url} -> ${status}: ${String((exception as any)?.message || exception)}`)
    } else {
      this.logger.warn(`${req.method} ${req.url} -> ${status}: ${error}`)
    }

    res.status(status).json({ error, ...(detail !== undefined ? { detail } : {}) })
  }
}
