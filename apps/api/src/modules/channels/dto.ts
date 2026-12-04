// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { z } from 'zod'

/**
 * Walidacja wejścia warstwy kont kanałów (zod) — wzorzec jak w module mail (apps/api/src/modules/mail/dto.ts).
 * Wszystkie komunikaty/etykiety UI po polsku. Konta dotyczą kanałów komunikatorów (WhatsApp/Messenger/SMS).
 */

/** Obsługiwane typy kont kanałów konektorów komunikatorów (poza 'email', który ma własny moduł). */
export const channelAccountTypeSchema = z.enum(['whatsapp', 'messenger', 'sms'])
export type ChannelAccountTypeInput = z.infer<typeof channelAccountTypeSchema>

/**
 * Konfiguracja niewrażliwa (NIE token) — zapisywana jawnie w ChannelAccount.config (Json).
 * - whatsapp: phoneNumberId (WhatsApp Cloud API), opcjonalnie wabaId; appSecret do weryfikacji podpisu webhooka.
 * - messenger: pageId (Facebook Page); appSecret do weryfikacji podpisu webhooka.
 * - sms: zależne od dostawcy (placeholder — pełna integracja w kolejnej fazie).
 * appSecret trzymamy w config (nie jest to token wysyłki) — to sekret aplikacji Meta do HMAC podpisu webhooka.
 */
export const channelAccountConfigSchema = z
  .object({
    phoneNumberId: z.string().min(1).optional(),
    wabaId: z.string().min(1).optional(),
    pageId: z.string().min(1).optional(),
    appSecret: z.string().min(1).optional(),
    graphVersion: z.string().regex(/^v\d+\.\d+$/, 'format: vXX.Y, np. v21.0').optional(),
    // dowolne dodatkowe pola dostawcy SMS (np. senderId) — luźne, walidowane przez konektor
    senderId: z.string().min(1).optional(),
  })
  .strict()
export type ChannelAccountConfigInput = z.infer<typeof channelAccountConfigSchema>

export const channelAccountCreateSchema = z.object({
  type: channelAccountTypeSchema,
  label: z.string().max(120).optional(),
  config: channelAccountConfigSchema.default({}),
  /** Token dostępu (WABA / Page token / token dostawcy SMS). Szyfrowany AES-256-GCM (aad=tenantId). */
  token: z.string().min(1),
})
export type ChannelAccountCreateInput = z.infer<typeof channelAccountCreateSchema>

export const channelAccountUpdateSchema = z.object({
  label: z.string().max(120).optional(),
  config: channelAccountConfigSchema.optional(),
  /** Podanie tokenu nadpisuje istniejący (ponowne szyfrowanie). Pominięcie = bez zmiany. */
  token: z.string().min(1).optional(),
})
export type ChannelAccountUpdateInput = z.infer<typeof channelAccountUpdateSchema>
