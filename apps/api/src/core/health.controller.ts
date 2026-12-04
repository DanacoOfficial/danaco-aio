// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Controller, Get, Header, Headers, UnauthorizedException } from '@nestjs/common'
import { PrismaService } from './prisma.service.js'
import { AppConfig } from './config.service.js'
import { MetricsService } from './metrics.service.js'
import { Public } from '../tenancy/auth.guard.js'

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cfg: AppConfig,
    private readonly metrics: MetricsService,
  ) {}

  @Public()
  @Get('health')
  async health() {
    const checks: Record<string, 'ok' | 'fail'> = {}
    try {
      await this.prisma.$queryRaw`SELECT 1`
      checks.db = 'ok'
    } catch {
      checks.db = 'fail'
    }
    const ok = Object.values(checks).every((c) => c === 'ok')
    return { ok, service: 'danaco-aio', version: this.cfg.version, ts: new Date().toISOString(), checks }
  }

  /**
   * GET /metrics — ekspozycja Prometheus (text/plain). Publiczny, ale gdy ustawiony
   * env METRICS_TOKEN, wymaga nagłówka Authorization: Bearer <token> (ochrona scrapingu).
   */
  @Public()
  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  metricsEndpoint(@Headers('authorization') authz?: string): string {
    const token = process.env.METRICS_TOKEN
    if (token) {
      const provided = authz?.startsWith('Bearer ') ? authz.slice(7) : undefined
      if (provided !== token) throw new UnauthorizedException({ error: 'metrics_unauthorized' })
    }
    return this.metrics.render()
  }
}
