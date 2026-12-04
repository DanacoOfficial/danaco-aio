// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect, vi, beforeEach } from 'vitest'
import crypto from 'node:crypto'
import { verifyMetaSignature } from './meta-graph.js'
import { WhatsappConnector, parseWhatsappPayload } from './whatsapp.connector.js'
import { MessengerConnector, parseMessengerPayload } from './messenger.connector.js'
import { extractWebhookTarget } from '../meta-webhook.controller.js'
import type { ResolvedAccount } from '../channel-accounts.service.js'
import type { AuthContext } from '../../../tenancy/types.js'

const auth: AuthContext = { tenantId: 't1', userId: 'u1', role: 'member', permissions: [] }

// --- Przykładowe payloady webhooków Meta (skrócone, realistyczne kształty) ---

function whatsappPayload(over: { phoneNumberId?: string; from?: string; text?: string; id?: string } = {}) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'WABA_ID',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '48500100200', phone_number_id: over.phoneNumberId ?? 'PNID_1' },
              contacts: [{ wa_id: over.from ?? '48555111222', profile: { name: 'Anna Klient' } }],
              messages: [
                {
                  from: over.from ?? '48555111222',
                  id: over.id ?? 'wamid.ABC',
                  timestamp: '1750000000',
                  type: 'text',
                  text: { body: over.text ?? 'Dzień dobry, mam pytanie' },
                },
              ],
            },
          },
        ],
      },
    ],
  }
}

function messengerPayload(over: { pageId?: string; from?: string; text?: string; mid?: string } = {}) {
  return {
    object: 'page',
    entry: [
      {
        id: over.pageId ?? 'PAGE_1',
        time: 1750000000000,
        messaging: [
          {
            sender: { id: over.from ?? 'PSID_999' },
            recipient: { id: over.pageId ?? 'PAGE_1' },
            timestamp: 1750000000000,
            message: { mid: over.mid ?? 'mid.XYZ', text: over.text ?? 'Cześć, czy jesteście otwarci?' },
          },
        ],
      },
    ],
  }
}

// --- Mocki magazynów ---

function makeInbound() {
  return {
    upsertConversation: vi.fn().mockResolvedValue({ id: 'conv-1' }),
    appendIncoming: vi.fn().mockImplementation(async (_a: AuthContext, m: any) => ({
      id: 'msg-1',
      tenantId: 't1',
      channel: m.channel,
      conversationId: m.conversationId,
      direction: 'in',
      from: m.from,
      to: m.to,
      bodyText: m.bodyText,
      attachments: [],
      externalId: m.externalId,
      sentAt: m.sentAt ?? '2026-06-01T00:00:00.000Z',
      flags: {},
    })),
  } as any
}

const store = {} as any // nieużywany w testach inbound

function waAccount(over: Partial<ResolvedAccount> = {}): ResolvedAccount {
  return { id: 'acc-wa', tenantId: 't1', type: 'whatsapp', token: 'TOK', config: { phoneNumberId: 'PNID_1', appSecret: 'S' }, ...over }
}
function msgAccount(over: Partial<ResolvedAccount> = {}): ResolvedAccount {
  return { id: 'acc-ms', tenantId: 't1', type: 'messenger', token: 'TOK', config: { pageId: 'PAGE_1', appSecret: 'S' }, ...over }
}

describe('verifyMetaSignature — weryfikacja podpisu X-Hub-Signature-256', () => {
  const secret = 'app-secret-123'
  const body = JSON.stringify({ hello: 'world' })
  const valid = 'sha256=' + crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex')

  it('akceptuje poprawny podpis HMAC-SHA256', () => {
    expect(verifyMetaSignature(body, valid, secret)).toBe(true)
  })

  it('odrzuca podpis policzony złym sekretem', () => {
    const bad = 'sha256=' + crypto.createHmac('sha256', 'inny-sekret').update(body, 'utf8').digest('hex')
    expect(verifyMetaSignature(body, bad, secret)).toBe(false)
  })

  it('odrzuca gdy body zmienione (manipulacja)', () => {
    expect(verifyMetaSignature(JSON.stringify({ hello: 'evil' }), valid, secret)).toBe(false)
  })

  it('odrzuca brak nagłówka lub brak app secret', () => {
    expect(verifyMetaSignature(body, undefined, secret)).toBe(false)
    expect(verifyMetaSignature(body, valid, undefined)).toBe(false)
  })

  it('odrzuca nagłówek o złym formacie', () => {
    expect(verifyMetaSignature(body, 'sha1=deadbeef', secret)).toBe(false)
    expect(verifyMetaSignature(body, 'deadbeef', secret)).toBe(false)
  })
})

describe('parseWhatsappPayload — normalizacja webhooka', () => {
  it('wyciąga wiadomość przychodzącą z nadawcą, treścią, externalId i czasem', () => {
    const out = parseWhatsappPayload(whatsappPayload())
    expect(out).toHaveLength(1)
    expect(out[0].from).toBe('48555111222')
    expect(out[0].fromName).toBe('Anna Klient')
    expect(out[0].text).toBe('Dzień dobry, mam pytanie')
    expect(out[0].externalId).toBe('wamid.ABC')
    expect(out[0].sentAt).toBe(new Date(1750000000 * 1000).toISOString())
  })

  it('zwraca pustą listę dla payloadu bez messages (np. status delivery)', () => {
    expect(parseWhatsappPayload({ entry: [{ changes: [{ value: { statuses: [{ status: 'delivered' }] } }] }] })).toEqual([])
    expect(parseWhatsappPayload({})).toEqual([])
  })
})

describe('parseMessengerPayload — normalizacja webhooka', () => {
  it('wyciąga wiadomość przychodzącą (PSID, treść, mid, czas)', () => {
    const out = parseMessengerPayload(messengerPayload())
    expect(out).toHaveLength(1)
    expect(out[0].from).toBe('PSID_999')
    expect(out[0].text).toBe('Cześć, czy jesteście otwarci?')
    expect(out[0].externalId).toBe('mid.XYZ')
    expect(out[0].sentAt).toBe(new Date(1750000000000).toISOString())
  })

  it('pomija echo (message.is_echo) i zdarzenia bez treści', () => {
    const echo = messengerPayload()
    ;(echo.entry[0].messaging[0].message as any).is_echo = true
    expect(parseMessengerPayload(echo)).toEqual([])
    expect(parseMessengerPayload({ entry: [{ messaging: [{ delivery: { mids: ['x'] } }] }] })).toEqual([])
  })
})

describe('extractWebhookTarget — ustalanie tenanta z payloadu', () => {
  it('whatsapp -> phone_number_id z metadata', () => {
    expect(extractWebhookTarget('whatsapp', whatsappPayload({ phoneNumberId: 'PNID_42' }))).toBe('PNID_42')
  })
  it('messenger -> entry.id (Page ID)', () => {
    expect(extractWebhookTarget('messenger', messengerPayload({ pageId: 'PAGE_42' }))).toBe('PAGE_42')
  })
  it('zwraca undefined dla pustego payloadu', () => {
    expect(extractWebhookTarget('whatsapp', {})).toBeUndefined()
  })
})

describe('WhatsappConnector.receiveForTenant — normalizacja -> UnifiedMessage + zapis', () => {
  let inbound: any
  let connector: WhatsappConnector
  beforeEach(() => {
    inbound = makeInbound()
    connector = new WhatsappConnector(store, inbound, {} as any)
  })

  it('zapisuje wiadomość przychodzącą scoped po tenancie z konta', async () => {
    const saved = await connector.receiveForTenant(auth, waAccount(), whatsappPayload())
    expect(saved).toHaveLength(1)
    expect(inbound.upsertConversation).toHaveBeenCalledWith(
      auth,
      expect.objectContaining({ channel: 'whatsapp', externalThreadId: '48555111222' }),
    )
    expect(inbound.appendIncoming).toHaveBeenCalledWith(
      auth,
      expect.objectContaining({
        channel: 'whatsapp',
        conversationId: 'conv-1',
        bodyText: 'Dzień dobry, mam pytanie',
        externalId: 'wamid.ABC',
        to: [{ address: 'PNID_1' }],
      }),
    )
    expect(saved[0].direction).toBe('in')
    expect(saved[0].from.address).toBe('48555111222')
  })

  it('pusty payload -> brak zapisu', async () => {
    const saved = await connector.receiveForTenant(auth, waAccount(), {})
    expect(saved).toEqual([])
    expect(inbound.appendIncoming).not.toHaveBeenCalled()
  })
})

describe('MessengerConnector.receiveForTenant — normalizacja -> UnifiedMessage + zapis', () => {
  it('zapisuje wiadomość przychodzącą z PSID jako wątkiem', async () => {
    const inbound = makeInbound()
    const connector = new MessengerConnector(store, inbound, {} as any)
    const saved = await connector.receiveForTenant(auth, msgAccount(), messengerPayload())
    expect(saved).toHaveLength(1)
    expect(inbound.upsertConversation).toHaveBeenCalledWith(
      auth,
      expect.objectContaining({ channel: 'messenger', externalThreadId: 'PSID_999' }),
    )
    expect(inbound.appendIncoming).toHaveBeenCalledWith(
      auth,
      expect.objectContaining({ channel: 'messenger', bodyText: 'Cześć, czy jesteście otwarci?', to: [{ address: 'PAGE_1' }] }),
    )
  })
})
