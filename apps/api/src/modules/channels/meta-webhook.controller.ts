// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common'
import type { Request } from 'express'
import { Logger } from '@nestjs/common'
import { ChannelAccountsService, type ResolvedAccount } from './channel-accounts.service.js'
import { WhatsappConnector } from './connectors/whatsapp.connector.js'
import { MessengerConnector } from './connectors/messenger.connector.js'
import { verifyMetaSignature } from './connectors/meta-graph.js'
import type { ChannelAccountTypeInput } from './dto.js'
import type { AuthContext } from '../../tenancy/types.js'
import { Public } from '../../tenancy/auth.guard.js'

const SUPPORTED = new Set<ChannelAccountTypeInput>(['whatsapp', 'messenger'])

/**
 * MetaWebhookController — PUBLICZNE endpointy webhooków Meta pod /api/channels/webhook/:provider.
 * Brak AuthGuard (dostawca nie ma sesji). Tenant wyznaczamy z dopasowania konta po identyfikatorze
 * z payloadu (phoneNumberId / pageId) — ChannelAccountsService.resolveByWebhookTarget.
 *
 * Ten kontroler ZASTĘPUJE szkielet webhooka z ChannelsController (tamten endpoint usunięto, by uniknąć
 * kolizji tras). Realizuje: GET (hub.challenge — weryfikacja subskrypcji Meta) oraz POST z realną
 * weryfikacją podpisu X-Hub-Signature-256 (HMAC-SHA256 z App Secret) i normalizacją przez konektor.
 *
 * Podpis: Meta liczy HMAC z DOKŁADNIE surowych bajtów body. main.ts ustawia `rawBody: true`,
 * więc `req.rawBody` (surowy Buffer) jest dostępne i używane do weryfikacji (poprawne bajtowo).
 * Fallback `JSON.stringify(body)` pozostaje tylko jako bezpiecznik na wypadek braku rawBody
 * (np. inny transport) — przy braku zgodności / braku App Secret zwracamy 403, nie przetwarzając.
 */
@Public() // dostawca Meta nie ma sesji; tenant wyznaczany z payloadu + weryfikacja podpisu HMAC
@Controller('channels/webhook')
export class MetaWebhookController {
  private readonly logger = new Logger(MetaWebhookController.name)

  constructor(
    private readonly accounts: ChannelAccountsService,
    private readonly whatsapp: WhatsappConnector,
    private readonly messenger: MessengerConnector,
  ) {}

  /**
   * GET weryfikacja subskrypcji Meta: zwraca hub.challenge gdy hub.mode=subscribe i token zgodny.
   * Verify token konfigurowany przez env META_WEBHOOK_VERIFY_TOKEN (wspólny dla aplikacji Meta).
   * Brak/niezgodność -> 403.
   */
  @Get(':provider')
  verify(
    @Param('provider') provider: string,
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ): string {
    this.assertProvider(provider)
    const expected = process.env.META_WEBHOOK_VERIFY_TOKEN || ''
    if (mode === 'subscribe' && expected && token === expected && challenge) {
      return challenge
    }
    throw new BadRequestException({ error: 'verification_failed' })
  }

  /**
   * POST odbiór zdarzeń. Weryfikuje podpis per-konto (App Secret z config), normalizuje i zapisuje.
   * ZAWSZE zwraca 200 {received:true} dla poprawnie podpisanych zdarzeń (Meta wymaga 200, inaczej retry),
   * 403 gdy podpis nie przechodzi. Brak dopasowanego konta -> 200 z ignored (cisza wobec dostawcy).
   */
  @Post(':provider')
  async receive(
    @Param('provider') provider: string,
    @Req() req: Request,
    @Headers('x-hub-signature-256') signature: string | undefined,
  ): Promise<{ received: boolean; processed?: number; ignored?: string }> {
    const type = this.assertProvider(provider)
    const payload = (req as unknown as { body?: unknown }).body

    // Ustal konto/tenanta z payloadu (phoneNumberId / pageId).
    const target = extractWebhookTarget(type, payload)
    if (!target) {
      this.logger.warn(`Webhook ${provider}: brak identyfikatora celu w payloadzie`)
      return { received: true, ignored: 'no_target' }
    }
    const match = await this.accounts.resolveByWebhookTarget(type, target)
    if (!match) {
      // Nie ujawniamy istnienia konta; przyjmujemy i ignorujemy.
      return { received: true, ignored: 'no_account' }
    }

    // Weryfikacja podpisu HMAC App Secret nad surowym body (fallback: kanoniczny JSON).
    const appSecret = match.account.config.appSecret
    const raw = rawBodyOf(req, payload)
    if (!verifyMetaSignature(raw, signature, appSecret)) {
      this.logger.warn(`Webhook ${provider}: niepoprawny podpis (tenant=${match.auth.tenantId})`)
      throw new BadRequestException({ error: 'invalid_signature' })
    }

    const saved = await this.dispatch(type, match.auth, match.account, payload)
    return { received: true, processed: saved }
  }

  private async dispatch(
    type: ChannelAccountTypeInput,
    auth: AuthContext,
    account: ResolvedAccount,
    payload: unknown,
  ): Promise<number> {
    if (type === 'whatsapp') return (await this.whatsapp.receiveForTenant(auth, account, payload)).length
    if (type === 'messenger') return (await this.messenger.receiveForTenant(auth, account, payload)).length
    return 0
  }

  private assertProvider(provider: string): ChannelAccountTypeInput {
    if (!SUPPORTED.has(provider as ChannelAccountTypeInput)) {
      throw new BadRequestException({ error: 'webhook_provider_not_supported', detail: provider })
    }
    return provider as ChannelAccountTypeInput
  }
}

/** Surowe body do podpisu: preferuj req.rawBody (gdy włączone), inaczej kanoniczny JSON.stringify. */
function rawBodyOf(req: Request, payload: unknown): string {
  const raw = (req as unknown as { rawBody?: Buffer | string }).rawBody
  if (raw) return Buffer.isBuffer(raw) ? raw.toString('utf8') : raw
  return JSON.stringify(payload ?? {})
}

/** Wyciąga identyfikator celu webhooka (phoneNumberId / pageId) z payloadu Meta — bez normalizacji treści. */
export function extractWebhookTarget(type: ChannelAccountTypeInput, payload: unknown): string | undefined {
  const p = payload as
    | {
        entry?: {
          id?: string
          changes?: { value?: { metadata?: { phone_number_id?: string } } }[]
        }[]
      }
    | undefined
  if (!p?.entry?.length) return undefined
  if (type === 'whatsapp') {
    for (const entry of p.entry) {
      for (const change of entry.changes ?? []) {
        const pnid = change.value?.metadata?.phone_number_id
        if (pnid) return pnid
      }
    }
    return undefined
  }
  // messenger: entry[].id = Page ID
  for (const entry of p.entry) {
    if (entry.id) return entry.id
  }
  return undefined
}
