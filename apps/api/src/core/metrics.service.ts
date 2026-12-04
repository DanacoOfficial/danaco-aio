// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable } from '@nestjs/common'

/**
 * MetricsService — lekki rejestr metryk w formacie Prometheus (bez zależności zewnętrznej).
 * Zlicza żądania HTTP po metodzie i statusie, mierzy czas odpowiedzi (histogram) oraz
 * eksponuje metryki procesu. Renderowane przez GET /metrics (patrz HealthController).
 *
 * Multi-tenant: NIE etykietujemy metryk tenantId (uniknięcie kardynalności + wycieku).
 */
@Injectable()
export class MetricsService {
  private readonly started = Date.now()
  /** Liczniki żądań: klucz `method|status` -> liczba. */
  private readonly requests = new Map<string, number>()
  /** Histogram czasu odpowiedzi (sekundy) — kubełki Prometheus. */
  private readonly buckets = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
  private readonly bucketCounts = new Array(this.buckets.length).fill(0)
  private durationSum = 0
  private durationCount = 0
  private errorsTotal = 0

  /** Rejestruje zakończone żądanie HTTP (metoda, status, czas w sekundach). */
  record(method: string, status: number, seconds: number): void {
    const key = `${method.toUpperCase()}|${status}`
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1)
    if (status >= 500) this.errorsTotal++
    this.durationSum += seconds
    this.durationCount++
    for (let i = 0; i < this.buckets.length; i++) {
      if (seconds <= this.buckets[i]) this.bucketCounts[i]++
    }
  }

  /** Renderuje metryki w formacie ekspozycji Prometheus (text/plain; version=0.0.4). */
  render(): string {
    const mem = process.memoryUsage()
    const lines: string[] = []

    lines.push('# HELP danaco_http_requests_total Liczba żądań HTTP po metodzie i statusie.')
    lines.push('# TYPE danaco_http_requests_total counter')
    for (const [key, count] of this.requests) {
      const [method, status] = key.split('|')
      lines.push(`danaco_http_requests_total{method="${method}",status="${status}"} ${count}`)
    }

    lines.push('# HELP danaco_http_errors_total Liczba odpowiedzi 5xx.')
    lines.push('# TYPE danaco_http_errors_total counter')
    lines.push(`danaco_http_errors_total ${this.errorsTotal}`)

    lines.push('# HELP danaco_http_request_duration_seconds Czas odpowiedzi HTTP.')
    lines.push('# TYPE danaco_http_request_duration_seconds histogram')
    let cumulative = 0
    for (let i = 0; i < this.buckets.length; i++) {
      cumulative = this.bucketCounts[i]
      lines.push(`danaco_http_request_duration_seconds_bucket{le="${this.buckets[i]}"} ${cumulative}`)
    }
    lines.push(`danaco_http_request_duration_seconds_bucket{le="+Inf"} ${this.durationCount}`)
    lines.push(`danaco_http_request_duration_seconds_sum ${this.durationSum.toFixed(6)}`)
    lines.push(`danaco_http_request_duration_seconds_count ${this.durationCount}`)

    lines.push('# HELP danaco_process_uptime_seconds Czas działania procesu.')
    lines.push('# TYPE danaco_process_uptime_seconds gauge')
    lines.push(`danaco_process_uptime_seconds ${((Date.now() - this.started) / 1000).toFixed(0)}`)

    lines.push('# HELP danaco_process_resident_memory_bytes Pamięć RSS procesu.')
    lines.push('# TYPE danaco_process_resident_memory_bytes gauge')
    lines.push(`danaco_process_resident_memory_bytes ${mem.rss}`)

    lines.push('# HELP danaco_process_heap_used_bytes Użyta sterta V8.')
    lines.push('# TYPE danaco_process_heap_used_bytes gauge')
    lines.push(`danaco_process_heap_used_bytes ${mem.heapUsed}`)

    return lines.join('\n') + '\n'
  }
}
