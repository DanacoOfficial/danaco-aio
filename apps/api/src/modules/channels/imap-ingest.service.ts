// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import type { EmailAccount } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import { MailService, type InboundMail } from '../mail/mail.service.js'
import { InboundStore } from './inbound.store.js'
import type { AuthContext } from '../../tenancy/types.js'

const DEFAULT_INTERVAL_MS = 180_000
const MIN_INTERVAL_MS = 30_000
const FETCH_LIMIT = 25

/**
 * ImapIngestService — periodyczny ingest skrzynek IMAP do skrzynki ZUNIFIKOWANEJ.
 *
 * Naprawia martwy szew z audytu (2026-06-28): brak workera ingestu => unified inbox kanału
 * 'email' był zawsze pusty (odczyt działał tylko w module poczty, nie w widoku zunifikowanym).
 *
 * Per konto EmailAccount: pobiera ostatnie wiadomości INBOX (MailService.fetchRecentInbox,
 * markSeen=false — NIE zmienia flag w skrzynce użytkownika), wątkuje po References/In-Reply-To/
 * Message-ID i zapisuje do Conversation/UnifiedMessage przez InboundStore. Dedup po
 * externalId=messageId (idempotentne względem kolejnych cykli pollingu).
 *
 * Harmonogram: setInterval (brak @nestjs/schedule w projekcie). Izolacja błędów per konto —
 * jedno niedostępne konto nie psuje pozostałych. Sterowanie env:
 *   CHANNELS_INGEST_DISABLED=1         — wyłącza poller,
 *   CHANNELS_INGEST_INTERVAL_MS=180000 — interwał (min 30s).
 */
@Injectable()
export class ImapIngestService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ImapIngestService.name)
  private timer?: ReturnType<typeof setInterval>
  private running = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly inbound: InboundStore,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.CHANNELS_INGEST_DISABLED === '1') {
      this.logger.log('Ingest IMAP wyłączony (test / CHANNELS_INGEST_DISABLED).')
      return
    }
    const raw = parseInt(process.env.CHANNELS_INGEST_INTERVAL_MS || String(DEFAULT_INTERVAL_MS), 10)
    const interval = Math.max(MIN_INTERVAL_MS, Number.isFinite(raw) ? raw : DEFAULT_INTERVAL_MS)
    this.timer = setInterval(() => void this.pollOnce(), interval)
    this.timer.unref?.() // nie blokuj wyjścia procesu
    this.logger.log(`Ingest IMAP aktywny (co ${Math.round(interval / 1000)}s).`)
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer)
  }

  /** Jeden cykl: wszystkie konta poczty (rola właściciela bazy), izolacja błędów per konto. */
  async pollOnce(): Promise<{ accounts: number; ingested: number }> {
    if (this.running) {
      this.logger.warn('Poprzedni cykl ingestu wciąż trwa — pomijam ten.')
      return { accounts: 0, ingested: 0 }
    }
    this.running = true
    let ingested = 0
    let accounts = 0
    try {
      const list = await this.prisma.emailAccount.findMany()
      accounts = list.length
      for (const acc of list) {
        try {
          ingested += await this.pollAccount(acc)
        } catch (e) {
          this.logger.warn(`Ingest konta ${acc.id} (tenant=${acc.tenantId}) nieudany: ${errMsg(e)}`)
        }
      }
    } finally {
      this.running = false
    }
    if (ingested > 0) this.logger.log(`Ingest IMAP: ${ingested} nowych wiadomości (kont: ${accounts}).`)
    return { accounts, ingested }
  }

  /** Ingest jednego konta: fetch INBOX -> dedup -> wątkowanie -> InboundStore. Zwraca liczbę NOWYCH. */
  async pollAccount(account: EmailAccount): Promise<number> {
    const auth: AuthContext = {
      tenantId: account.tenantId,
      userId: account.userId,
      role: 'owner',
      permissions: [],
    }
    const mails = await this.mail.fetchRecentInbox(account, FETCH_LIMIT)
    let n = 0
    // od najstarszej do najnowszej — lastMessageAt rośnie chronologicznie
    for (const m of [...mails].reverse()) {
      const externalId = m.messageId ?? `uid:${account.id}:${m.uid}`
      // Dedup PRZED zapisem: pomija już zingestowane (idempotencja pollingu, oszczędność zapisów).
      const exists = await this.prisma.unifiedMessage.findFirst({
        where: { tenantId: auth.tenantId, externalId, direction: 'in' },
        select: { id: true },
      })
      if (exists) continue

      const conv = await this.inbound.upsertConversation(auth, {
        channel: 'email',
        externalThreadId: this.threadId(m, account.id),
        subject: m.subject,
      })
      await this.inbound.appendIncoming(auth, {
        conversationId: conv.id,
        channel: 'email',
        from: m.from[0] ?? { name: '', address: account.email },
        to: m.to,
        subject: m.subject,
        bodyText: m.text ?? undefined,
        bodyHtml: m.html ?? undefined,
        externalId,
        sentAt: m.date ?? undefined,
      })
      n++
    }
    return n
  }

  /** Wątek = korzeń: pierwszy z References, inaczej In-Reply-To, inaczej własny Message-ID. */
  threadId(m: Pick<InboundMail, 'references' | 'inReplyTo' | 'messageId' | 'uid'>, accountId: string): string {
    if (m.references && m.references.length) return m.references[0]
    if (m.inReplyTo) return m.inReplyTo
    if (m.messageId) return m.messageId
    return `uid:${accountId}:${m.uid}`
  }
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
