// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { ChannelAccount } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import { CryptoService } from '../../core/crypto.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import type { ChannelAccountConfigInput, ChannelAccountCreateInput, ChannelAccountTypeInput, ChannelAccountUpdateInput } from './dto.js'

/** Widok konta dla UI — BEZ tokenu (token nigdy nie opuszcza backendu). */
export interface ChannelAccountView {
  id: string
  type: ChannelAccountTypeInput
  label: string
  status: string
  config: PublicConfig
  hasToken: boolean
  createdAt: string
  updatedAt: string
}

/** Konfiguracja zwracana do UI — appSecret zamaskowany (sekret). */
export interface PublicConfig {
  phoneNumberId?: string
  wabaId?: string
  pageId?: string
  graphVersion?: string
  senderId?: string
  appSecretSet: boolean
}

/** Konto z odszyfrowanym tokenem i parsowanym config — do użytku WYŁĄCZNIE wewnątrz backendu (konektory). */
export interface ResolvedAccount {
  id: string
  tenantId: string
  type: ChannelAccountTypeInput
  token: string
  config: ChannelAccountConfigInput
}

/**
 * ChannelAccountsService — CRUD kont kanałów komunikatorów (model ChannelAccount) + rozwiązywanie
 * poświadczeń dla konektorów. KRYTYCZNE: każde zapytanie scopowane po auth.tenantId
 * (izolacja multi-tenant). Token szyfrowany AES-256-GCM przez CryptoService (aad=tenantId).
 *
 * Routing webhooków: resolveByWebhookTarget() znajduje konto (i tym samym tenanta) po identyfikatorze
 * z payloadu (phoneNumberId dla WhatsApp, pageId dla Messenger) — webhook jest publiczny i nie ma sesji,
 * więc tenant wyznaczamy z dopasowania konta. Bez dopasowania -> brak przetwarzania (cisza wobec dostawcy).
 */
@Injectable()
export class ChannelAccountsService {
  private readonly logger = new Logger(ChannelAccountsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
  ) {}

  // ---------- CRUD (scope: auth.tenantId) ----------

  async list(auth: AuthContext, type?: ChannelAccountTypeInput): Promise<ChannelAccountView[]> {
    const rows = await this.prisma.channelAccount.findMany({
      where: { tenantId: auth.tenantId, ...(type ? { type } : {}) },
      orderBy: { createdAt: 'desc' },
    })
    return rows.map((r) => this.toView(r))
  }

  async get(auth: AuthContext, id: string): Promise<ChannelAccountView> {
    return this.toView(await this.findOwned(auth, id))
  }

  async create(auth: AuthContext, input: ChannelAccountCreateInput): Promise<ChannelAccountView> {
    this.assertConfigForType(input.type, input.config)
    const created = await this.prisma.channelAccount.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        type: input.type,
        label: input.label ?? '',
        config: (input.config ?? {}) as unknown as object,
        tokenEnc: this.crypto.encryptSecret(input.token, auth.tenantId),
        status: 'disconnected',
      },
    })
    return this.toView(created)
  }

  async update(auth: AuthContext, id: string, input: ChannelAccountUpdateInput): Promise<ChannelAccountView> {
    const existing = await this.findOwned(auth, id)
    const nextConfig = input.config ?? (existing.config as unknown as ChannelAccountConfigInput)
    if (input.config) this.assertConfigForType(existing.type as ChannelAccountTypeInput, input.config)

    const updated = await this.prisma.channelAccount.update({
      where: { id: existing.id },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.config !== undefined ? { config: nextConfig as unknown as object } : {}),
        ...(input.token !== undefined ? { tokenEnc: this.crypto.encryptSecret(input.token, auth.tenantId) } : {}),
      },
    })
    return this.toView(updated)
  }

  async remove(auth: AuthContext, id: string): Promise<{ deleted: true }> {
    const existing = await this.findOwned(auth, id)
    await this.prisma.channelAccount.delete({ where: { id: existing.id } })
    return { deleted: true }
  }

  // ---------- rozwiązywanie poświadczeń ----------

  /**
   * Zwraca konto z odszyfrowanym tokenem (scope: tenantId). Opcjonalnie wymusza typ.
   * Rzuca NotFound gdy konto nie istnieje/obce; 'channel_not_configured' gdy brak tokenu/typ niezgodny.
   */
  async resolveForTenant(auth: AuthContext, id: string, expectedType?: ChannelAccountTypeInput): Promise<ResolvedAccount> {
    const acc = await this.findOwned(auth, id)
    if (expectedType && acc.type !== expectedType) throw new BadRequestException({ error: 'channel_type_mismatch' })
    return this.resolve(acc)
  }

  /**
   * Znajduje konto (i tenanta) na podstawie celu webhooka z payloadu Meta:
   *   - whatsapp: phoneNumberId (config.phoneNumberId),
   *   - messenger: pageId (config.pageId).
   * Używane przez publiczny endpoint webhooka (brak sesji -> tenant z dopasowania konta).
   * Zwraca null gdy brak dopasowania (świadomie nie ujawniamy istnienia konta dostawcy).
   */
  async resolveByWebhookTarget(
    type: ChannelAccountTypeInput,
    target: string,
  ): Promise<{ auth: AuthContext; account: ResolvedAccount } | null> {
    if (!target) return null
    const key = type === 'whatsapp' ? 'phoneNumberId' : 'pageId'
    const rows = await this.prisma.channelAccount.findMany({
      where: { type, config: { path: [key], equals: target } },
    })
    const acc = rows[0]
    if (!acc) return null
    if (rows.length > 1) {
      this.logger.warn(`Webhook ${type}: wiele kont dla ${key}=${target} — używam pierwszego (acc=${acc.id})`)
    }
    const resolved = this.resolve(acc)
    // AuthContext minimalny dla zapisu inbound — uprawnienia puste (operacja systemowa, nie HTTP).
    const auth: AuthContext = { tenantId: acc.tenantId, userId: acc.userId, role: 'member', permissions: [] }
    return { auth, account: resolved }
  }

  // ---------- test połączenia ----------

  /**
   * Test połączenia: WhatsApp -> Phone Number Info; Messenger -> /me. Zwraca {connected, detail}.
   * Aktualizuje status konta (connected/error) — pomocniczo dla UI.
   * SZCZERZE: bez ważnych poświadczeń Meta zwróci connected:false z czytelnym detail.
   */
  async testConnection(
    auth: AuthContext,
    id: string,
    probe: (acc: ResolvedAccount) => Promise<{ connected: boolean; detail?: string }>,
  ): Promise<{ connected: boolean; detail?: string }> {
    const acc = await this.resolveForTenant(auth, id)
    let result: { connected: boolean; detail?: string }
    try {
      result = await probe(acc)
    } catch (err) {
      this.logger.warn(`Test połączenia konta ${id} nieudany: ${err instanceof Error ? err.message : String(err)}`)
      result = { connected: false, detail: 'test_failed' }
    }
    await this.prisma.channelAccount
      .updateMany({
        where: { id: acc.id, tenantId: auth.tenantId },
        data: { status: result.connected ? 'connected' : 'error' },
      })
      .catch(() => {})
    return result
  }

  // ---------- pomocnicze ----------

  private async findOwned(auth: AuthContext, id: string): Promise<ChannelAccount> {
    const acc = await this.prisma.channelAccount.findFirst({ where: { id, tenantId: auth.tenantId } })
    if (!acc) throw new NotFoundException({ error: 'channel_account_not_found' })
    return acc
  }

  private resolve(acc: ChannelAccount): ResolvedAccount {
    let token: string
    try {
      token = this.crypto.decryptSecret(acc.tokenEnc, acc.tenantId)
    } catch (err) {
      this.logger.error(`Deszyfrowanie tokenu konta ${acc.id} nieudane: ${err instanceof Error ? err.message : String(err)}`)
      throw new BadRequestException({ error: 'channel_not_configured' })
    }
    if (!token) throw new BadRequestException({ error: 'channel_not_configured' })
    return {
      id: acc.id,
      tenantId: acc.tenantId,
      type: acc.type as ChannelAccountTypeInput,
      token,
      config: (acc.config as unknown as ChannelAccountConfigInput) ?? {},
    }
  }

  /** Walidacja semantyczna config względem typu (zod sprawdza kształt, tu wymagane pola). */
  private assertConfigForType(type: ChannelAccountTypeInput, config: ChannelAccountConfigInput): void {
    if (type === 'whatsapp' && !config.phoneNumberId) {
      throw new BadRequestException({ error: 'invalid', detail: 'whatsapp wymaga config.phoneNumberId' })
    }
    if (type === 'messenger' && !config.pageId) {
      throw new BadRequestException({ error: 'invalid', detail: 'messenger wymaga config.pageId' })
    }
  }

  private toView(acc: ChannelAccount): ChannelAccountView {
    const cfg = (acc.config as unknown as ChannelAccountConfigInput) ?? {}
    return {
      id: acc.id,
      type: acc.type as ChannelAccountTypeInput,
      label: acc.label,
      status: acc.status,
      config: {
        phoneNumberId: cfg.phoneNumberId,
        wabaId: cfg.wabaId,
        pageId: cfg.pageId,
        graphVersion: cfg.graphVersion,
        senderId: cfg.senderId,
        appSecretSet: !!cfg.appSecret,
      },
      hasToken: !!acc.tokenEnc,
      createdAt: acc.createdAt.toISOString(),
      updatedAt: acc.updatedAt.toISOString(),
    }
  }
}
