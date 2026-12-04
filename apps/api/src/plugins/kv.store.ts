// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable } from '@nestjs/common'
import { PrismaService } from '../core/prisma.service.js'

/**
 * PluginKvStore — magazyn klucz-wartość dla wtyczek (model PluginKv).
 *
 * KRYTYCZNE (izolacja multi-tenant): każdy odczyt/zapis jest scopowany po
 * (tenantId, pluginId). Wtyczka NIGDY nie widzi danych innego tenanta ani innej
 * wtyczki — para (tenantId, pluginId) tworzy odizolowaną przestrzeń nazw kluczy
 * (wymuszone unikalnością @@unique([tenantId, pluginId, key]) w schemacie).
 *
 * Wartości przechowywane jako JSON (kolumna Json), więc dozwolone są tylko
 * struktury serializowalne do JSON.
 */
@Injectable()
export class PluginKvStore {
  constructor(private readonly prisma: PrismaService) {}

  /** Odczyt wartości; `undefined` gdy klucz nie istnieje w danej przestrzeni. */
  async get(tenantId: string, pluginId: string, key: string): Promise<unknown> {
    const row = await this.prisma.pluginKv.findUnique({
      where: { tenantId_pluginId_key: { tenantId, pluginId, key } },
      select: { value: true },
    })
    return row ? (row.value as unknown) : undefined
  }

  /** Zapis (upsert) wartości w przestrzeni (tenantId, pluginId). */
  async set(tenantId: string, pluginId: string, key: string, value: unknown): Promise<void> {
    // Prisma Json nie przyjmuje `undefined` — normalizujemy do null (jawny brak).
    const json = (value === undefined ? null : value) as never
    await this.prisma.pluginKv.upsert({
      where: { tenantId_pluginId_key: { tenantId, pluginId, key } },
      create: { tenantId, pluginId, key, value: json },
      update: { value: json },
    })
  }

  /** Usuwa klucz; brak klucza nie jest błędem (idempotentne). */
  async delete(tenantId: string, pluginId: string, key: string): Promise<void> {
    await this.prisma.pluginKv.deleteMany({ where: { tenantId, pluginId, key } })
  }

  /** Lista kluczy w przestrzeni (tenantId, pluginId) — pomocne do diagnostyki/UI. */
  async keys(tenantId: string, pluginId: string): Promise<string[]> {
    const rows = await this.prisma.pluginKv.findMany({
      where: { tenantId, pluginId },
      select: { key: true },
      orderBy: { key: 'asc' },
    })
    return rows.map((r) => r.key)
  }
}
