// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import type { Response } from 'express'

/**
 * Rejestr otwartych połączeń SSE (Server-Sent Events).
 * Trzyma mapę aktywnych połączeń kluczowanych po "tenantId:userId" — jeden użytkownik
 * może mieć wiele otwartych kart/urządzeń, więc dla klucza trzymamy zbiór połączeń.
 *
 * KRYTYCZNE (multi-tenant): klucz zawsze zawiera tenantId, więc push nigdy nie
 * przecieka między tenantami. Dodatkowo każde połączenie pamięta swój tenantId/userId.
 *
 * Bez zewnętrznych zależności — natywne SSE na express Response.
 */

/** Pojedyncze, zarejestrowane połączenie SSE. */
export interface SseConnection {
  /** Stabilny identyfikator połączenia (do usuwania na close). */
  id: string
  tenantId: string
  userId: string
  res: Response
}

/** Zdarzenie wypchnięte do klienta (nazwa zdarzenia SSE + dowolne dane JSON). */
export interface SsePushEvent {
  event: string
  data: unknown
}

@Injectable()
export class SseRegistry {
  private readonly logger = new Logger(SseRegistry.name)

  /** klucz "tenantId:userId" -> zbiór połączeń tego użytkownika. */
  private readonly byUser = new Map<string, Set<SseConnection>>()

  private seq = 0

  /** Klucz scope'ujący po tenancie i użytkowniku. */
  private key(tenantId: string, userId: string): string {
    return `${tenantId}:${userId}`
  }

  /**
   * Rejestruje nowe połączenie SSE i zwraca jego rekord (z nadanym id).
   * Wywołujący odpowiada za wypisanie nagłówków SSE oraz za wywołanie remove() na close.
   */
  add(tenantId: string, userId: string, res: Response): SseConnection {
    const conn: SseConnection = { id: `c${++this.seq}`, tenantId, userId, res }
    const k = this.key(tenantId, userId)
    let set = this.byUser.get(k)
    if (!set) {
      set = new Set<SseConnection>()
      this.byUser.set(k, set)
    }
    set.add(conn)
    return conn
  }

  /** Usuwa połączenie z rejestru (na zamknięciu strumienia). Czyści pusty zbiór. */
  remove(conn: SseConnection): void {
    const k = this.key(conn.tenantId, conn.userId)
    const set = this.byUser.get(k)
    if (!set) return
    set.delete(conn)
    if (set.size === 0) this.byUser.delete(k)
  }

  /** Liczba aktywnych połączeń danego użytkownika (głównie do testów/diagnostyki). */
  countFor(tenantId: string, userId: string): number {
    return this.byUser.get(this.key(tenantId, userId))?.size ?? 0
  }

  /**
   * Wypycha zdarzenie do WSZYSTKICH otwartych połączeń danego użytkownika (w obrębie tenanta).
   * Zwraca liczbę połączeń, do których faktycznie zapisano. Zapis odpornym try/catch —
   * martwe połączenie jest usuwane z rejestru.
   */
  pushToUser(tenantId: string, userId: string, ev: SsePushEvent): number {
    const set = this.byUser.get(this.key(tenantId, userId))
    if (!set || set.size === 0) return 0
    let delivered = 0
    // Kopia, bo remove() podczas iteracji mutuje zbiór.
    for (const conn of [...set]) {
      if (this.write(conn, ev)) delivered++
    }
    return delivered
  }

  /** Wysyła komentarz keep-alive (ping) do jednego połączenia. Zwraca false, gdy zapis padł. */
  ping(conn: SseConnection): boolean {
    try {
      conn.res.write(`: ping ${Date.now()}\n\n`)
      return true
    } catch (e) {
      this.logger.warn(`SSE ping nie powiódł się (${conn.id}): ${(e as Error).message}`)
      this.remove(conn)
      return false
    }
  }

  /** Formatuje i zapisuje zdarzenie SSE do jednego połączenia. */
  private write(conn: SseConnection, ev: SsePushEvent): boolean {
    try {
      const payload = typeof ev.data === 'string' ? ev.data : JSON.stringify(ev.data)
      conn.res.write(`event: ${ev.event}\n`)
      conn.res.write(`data: ${payload}\n\n`)
      return true
    } catch (e) {
      this.logger.warn(`SSE zapis nie powiódł się (${conn.id}): ${(e as Error).message}`)
      this.remove(conn)
      return false
    }
  }
}
