// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect } from 'vitest'
import { MetricsService } from './metrics.service.js'

describe('MetricsService', () => {
  it('zlicza żądania po metodzie/statusie i renderuje format Prometheus', () => {
    const m = new MetricsService()
    m.record('GET', 200, 0.02)
    m.record('GET', 200, 0.2)
    m.record('POST', 500, 1.5)
    const out = m.render()
    expect(out).toContain('danaco_http_requests_total{method="GET",status="200"} 2')
    expect(out).toContain('danaco_http_requests_total{method="POST",status="500"} 1')
    expect(out).toContain('danaco_http_errors_total 1') // jeden 5xx
    expect(out).toContain('danaco_http_request_duration_seconds_count 3')
    expect(out).toMatch(/danaco_http_request_duration_seconds_bucket\{le="\+Inf"\} 3/)
    expect(out).toContain('danaco_process_resident_memory_bytes')
    expect(out).toContain('# TYPE danaco_http_requests_total counter')
  })

  it('histogram kumuluje w odpowiednich kubełkach', () => {
    const m = new MetricsService()
    m.record('GET', 200, 0.02) // <= 0.025
    const out = m.render()
    // kubełek le=0.01 nie obejmuje 0.02, le=0.025 obejmuje
    expect(out).toMatch(/le="0.01"\} 0/)
    expect(out).toMatch(/le="0.025"\} 1/)
  })
})
