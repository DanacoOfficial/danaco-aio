// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common'
import type { Request, Response } from 'express'
import { Observable } from 'rxjs'
import { finalize } from 'rxjs/operators'
import { MetricsService } from './metrics.service.js'

/**
 * MetricsInterceptor — globalny interceptor mierzący czas i status każdego żądania HTTP
 * i raportujący do MetricsService. Rejestrowany jako APP_INTERCEPTOR (CoreModule).
 * Pomija samą trasę /metrics (uniknięcie samo-pomiaru scrapingu).
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle()
    const req = ctx.switchToHttp().getRequest<Request>()
    if (req.path === '/metrics' || req.path === '/api/metrics') return next.handle()
    const res = ctx.switchToHttp().getResponse<Response>()
    const start = process.hrtime.bigint()
    return next.handle().pipe(
      finalize(() => {
        const seconds = Number(process.hrtime.bigint() - start) / 1e9
        this.metrics.record(req.method, res.statusCode, seconds)
      }),
    )
  }
}
