// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { EmailAccount } from '@prisma/client'
import { PrismaService } from '../../core/prisma.service.js'
import { CryptoService } from '../../core/crypto.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import { ImapEngine, type EngineAccount } from './imap.engine.js'
import { SmtpEngine, type OutgoingMessage, type SmtpAccount } from './smtp.engine.js'
import { PROVIDER_PRESETS, presetForEmail } from './presets.js'
import {
  accountSchema,
  accountUpdateSchema,
  accountTestSchema,
  sendSchema,
  draftSchema,
  type AccountInput,
  type AccountUpdateInput,
  type AccountTestInput,
} from './dto.js'
import { z } from 'zod'

/** Adres w wiadomości (nazwa + e-mail). */
export interface InboundMailAddr {
  name: string
  address: string
}

/** Znormalizowana wiadomość przychodząca z INBOX (dla ingestu skrzynki zunifikowanej). */
export interface InboundMail {
  uid: number
  messageId: string | null
  inReplyTo: string | null
  references: string[]
  subject: string
  from: InboundMailAddr[]
  to: InboundMailAddr[]
  date: string | null
  text: string | null
  html: string | null
}

/**
 * MailService — logika modułu poczty (konektor IMAP/SMTP).
 * KRYTYCZNE: każde zapytanie domenowe scopowane po tenantId (izolacja multi-tenant).
 * Sekret konta: CryptoService.encryptSecret(password, tenantId) -> secretEnc; decrypt z aad=tenantId.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly imap: ImapEngine,
    private readonly smtp: SmtpEngine,
  ) {}

  // ---------- presety ----------
  presets() {
    return { presets: PROVIDER_PRESETS }
  }
  presetFor(email: string) {
    return { preset: presetForEmail(email) }
  }

  // ---------- mapowanie/scoping kont ----------

  /** Publiczny widok konta — BEZ sekretu. */
  private publicAccount(a: EmailAccount) {
    return {
      id: a.id,
      label: a.label,
      email: a.email,
      fromName: a.fromName,
      replyTo: a.replyTo,
      imapHost: a.imapHost,
      imapPort: a.imapPort,
      imapSecure: a.imapSecure,
      smtpHost: a.smtpHost,
      smtpPort: a.smtpPort,
      smtpSecure: a.smtpSecure,
      smtpStarttls: a.smtpStarttls,
      username: a.username,
      color: a.color,
      sortOrder: a.sortOrder,
    }
  }

  /** Pobiera konto SCOPOWANE po tenantId; 404 gdy nie istnieje lub należy do innego tenanta. */
  private async loadAccount(auth: AuthContext, accountId: string): Promise<EmailAccount> {
    const a = await this.prisma.emailAccount.findFirst({ where: { id: accountId, tenantId: auth.tenantId } })
    if (!a) throw new NotFoundException({ error: 'account_not_found' })
    return a
  }

  /** Buduje konfigurację silnika IMAP z odszyfrowanym hasłem (aad=tenantId). poolKey izoluje per tenant. */
  private engineAccount(a: EmailAccount): EngineAccount {
    return {
      poolKey: `${a.tenantId}:${a.id}`,
      email: a.email,
      imapHost: a.imapHost,
      imapPort: a.imapPort,
      imapSecure: a.imapSecure,
      username: a.username,
      password: this.crypto.decryptSecret(a.secretEnc, a.tenantId),
    }
  }

  private smtpAccount(a: EmailAccount): SmtpAccount {
    return {
      ...this.engineAccount(a),
      fromName: a.fromName,
      replyTo: a.replyTo,
      smtpHost: a.smtpHost,
      smtpPort: a.smtpPort,
      smtpSecure: a.smtpSecure,
      smtpStarttls: a.smtpStarttls,
    }
  }

  private parse<S extends z.ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
    const r = schema.safeParse(body)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  // ---------- CRUD kont ----------

  async listAccounts(auth: AuthContext) {
    const rows = await this.prisma.emailAccount.findMany({
      where: { tenantId: auth.tenantId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    })
    return { accounts: rows.map((a) => this.publicAccount(a)) }
  }

  async createAccount(auth: AuthContext, body: unknown) {
    const d: AccountInput = this.parse(accountSchema, body)
    const created = await this.prisma.emailAccount.create({
      data: {
        tenantId: auth.tenantId,
        userId: auth.userId,
        label: d.label || d.email,
        email: d.email.toLowerCase(),
        fromName: d.fromName || '',
        replyTo: d.replyTo || '',
        imapHost: d.imapHost,
        imapPort: d.imapPort,
        imapSecure: d.imapSecure,
        smtpHost: d.smtpHost,
        smtpPort: d.smtpPort,
        smtpSecure: d.smtpSecure,
        smtpStarttls: d.smtpStarttls,
        username: d.username,
        secretEnc: this.crypto.encryptSecret(d.password, auth.tenantId),
        color: d.color || '#1A4D2E',
        sortOrder: 0,
      },
    })
    return { ok: true, account: this.publicAccount(created) }
  }

  async updateAccount(auth: AuthContext, accountId: string, body: unknown) {
    const existing = await this.loadAccount(auth, accountId)
    const d: AccountUpdateInput = this.parse(accountUpdateSchema, body)
    const data: Record<string, unknown> = {}
    if (d.label !== undefined) data.label = d.label
    if (d.email !== undefined) data.email = d.email.toLowerCase()
    if (d.fromName !== undefined) data.fromName = d.fromName
    if (d.replyTo !== undefined) data.replyTo = d.replyTo
    if (d.imapHost !== undefined) data.imapHost = d.imapHost
    if (d.imapPort !== undefined) data.imapPort = d.imapPort
    if (d.imapSecure !== undefined) data.imapSecure = d.imapSecure
    if (d.smtpHost !== undefined) data.smtpHost = d.smtpHost
    if (d.smtpPort !== undefined) data.smtpPort = d.smtpPort
    if (d.smtpSecure !== undefined) data.smtpSecure = d.smtpSecure
    if (d.smtpStarttls !== undefined) data.smtpStarttls = d.smtpStarttls
    if (d.username !== undefined) data.username = d.username
    if (d.color !== undefined) data.color = d.color
    if (d.password) data.secretEnc = this.crypto.encryptSecret(d.password, auth.tenantId)

    // updateMany ze scope po tenantId (podwójna ochrona izolacji)
    await this.prisma.emailAccount.updateMany({ where: { id: existing.id, tenantId: auth.tenantId }, data })
    const updated = await this.loadAccount(auth, accountId)
    return { ok: true, account: this.publicAccount(updated) }
  }

  async deleteAccount(auth: AuthContext, accountId: string) {
    await this.loadAccount(auth, accountId)
    await this.prisma.emailAccount.deleteMany({ where: { id: accountId, tenantId: auth.tenantId } })
    return { ok: true }
  }

  // ---------- testy połączenia ----------

  /** Test ad-hoc (przed zapisem konta) — nie czyta bazy, używa danych z requestu. */
  async testAdHoc(auth: AuthContext, body: unknown) {
    const d: AccountTestInput = this.parse(accountTestSchema, body)
    const out: { imap?: { ok: boolean; error?: string }; smtp?: { ok: boolean; error?: string } } = {}
    const eng: EngineAccount = {
      poolKey: `test:${auth.tenantId}:${d.username}`,
      email: d.username,
      imapHost: d.imapHost,
      imapPort: d.imapPort,
      imapSecure: d.imapSecure,
      username: d.username,
      password: d.password,
    }
    try {
      await this.imap.testConnection(eng)
      out.imap = { ok: true }
    } catch {
      out.imap = { ok: false, error: 'imap_connection_failed' }
    }
    if (d.smtpHost && d.smtpPort) {
      try {
        await this.smtp.verify({
          ...eng,
          fromName: '',
          replyTo: '',
          smtpHost: d.smtpHost,
          smtpPort: d.smtpPort,
          smtpSecure: !!d.smtpSecure,
          smtpStarttls: d.smtpStarttls ?? true,
        })
        out.smtp = { ok: true }
      } catch {
        out.smtp = { ok: false, error: 'smtp_connection_failed' }
      }
    }
    return out
  }

  /** Test zapisanego konta. */
  async testAccount(auth: AuthContext, accountId: string) {
    const a = await this.loadAccount(auth, accountId)
    const out: { imap: { ok: boolean; error?: string }; smtp: { ok: boolean; error?: string } } = {
      imap: { ok: false },
      smtp: { ok: false },
    }
    try {
      await this.imap.testConnection(this.engineAccount(a))
      out.imap = { ok: true }
    } catch {
      out.imap = { ok: false, error: 'imap_connection_failed' }
    }
    try {
      await this.smtp.verify(this.smtpAccount(a))
      out.smtp = { ok: true }
    } catch {
      out.smtp = { ok: false, error: 'smtp_connection_failed' }
    }
    return out
  }

  // ---------- odczyt skrzynki ----------

  async folders(auth: AuthContext, accountId: string) {
    const a = await this.loadAccount(auth, accountId)
    return { folders: await this.imap.listFolders(this.engineAccount(a)) }
  }

  async messages(auth: AuthContext, accountId: string, opts: { folder: string; limit: number; offset: number; search?: string }) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.listMessages(this.engineAccount(a), opts.folder, {
      limit: opts.limit,
      offset: opts.offset,
      search: opts.search,
    })
  }

  async message(auth: AuthContext, accountId: string, opts: { folder: string; uid: number; markSeen: boolean }) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.getMessage(this.engineAccount(a), opts.folder, opts.uid, opts.markSeen)
  }

  async attachment(auth: AuthContext, accountId: string, opts: { folder: string; uid: number; index: number }) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.getAttachment(this.engineAccount(a), opts.folder, opts.uid, opts.index)
  }

  // ---------- operacje na wiadomościach ----------

  async setFlag(auth: AuthContext, accountId: string, folder: string, uid: number, flag: string, value: boolean) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.setFlag(this.engineAccount(a), folder, uid, flag, value)
  }

  async move(auth: AuthContext, accountId: string, folder: string, uid: number, dest: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.moveMessage(this.engineAccount(a), folder, uid, dest)
  }

  async remove(auth: AuthContext, accountId: string, folder: string, uid: number) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.deleteMessage(this.engineAccount(a), folder, uid)
  }

  // ---------- wysyłka / szkice ----------

  private toOutgoing(d: z.infer<typeof draftSchema>): OutgoingMessage {
    return {
      to: d.to || [],
      cc: d.cc,
      bcc: d.bcc,
      subject: d.subject ?? '',
      html: d.html,
      text: d.text,
      inReplyTo: d.inReplyTo,
      references: d.references,
      attachments: d.attachments?.map((x) => ({
        filename: x.filename,
        content: Buffer.from(x.contentBase64, 'base64'),
        contentType: x.contentType,
      })),
      priority: d.priority,
      sensitivity: d.sensitivity,
      readReceipt: d.readReceipt,
      replyTo: d.replyTo,
    }
  }

  async send(auth: AuthContext, accountId: string, body: unknown) {
    const a = await this.loadAccount(auth, accountId)
    const d = this.parse(sendSchema, body)
    return this.smtp.sendMail(this.smtpAccount(a), this.toOutgoing(d))
  }

  /**
   * Dla ingestu skrzynki zunifikowanej (ChannelsModule): pobiera ostatnie wiadomości z INBOX
   * konta i zwraca je w postaci znormalizowanej (z nagłówkami wątkowania). Przyjmuje rekord
   * EmailAccount (poller iteruje konta globalnie jako rola właściciela bazy) i sam deszyfruje
   * hasło (aad=tenantId) przez engineAccount. markSeen=false — ingest NIE zmienia flag w skrzynce.
   */
  async fetchRecentInbox(account: EmailAccount, limit = 25): Promise<InboundMail[]> {
    const ea = this.engineAccount(account)
    const list = await this.imap.listMessages(ea, 'INBOX', { limit })
    const out: InboundMail[] = []
    for (const env of list.messages) {
      const full = await this.imap.getMessage(ea, 'INBOX', env.uid, false)
      out.push({
        uid: env.uid,
        messageId: full.messageId,
        inReplyTo: full.inReplyTo,
        references: full.references ?? [],
        subject: full.subject,
        from: full.from,
        to: full.to,
        date: full.date,
        text: full.text,
        html: full.html,
      })
    }
    return out
  }

  async saveDraft(auth: AuthContext, accountId: string, body: unknown) {
    const a = await this.loadAccount(auth, accountId)
    const d = this.parse(draftSchema, { to: [], ...(body as object) })
    return this.smtp.saveDraft(this.smtpAccount(a), this.toOutgoing(d))
  }

  // ---------- foldery ----------

  async createFolder(auth: AuthContext, accountId: string, path: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.createFolder(this.engineAccount(a), path)
  }
  async renameFolder(auth: AuthContext, accountId: string, path: string, newPath: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.renameFolder(this.engineAccount(a), path, newPath)
  }
  async deleteFolder(auth: AuthContext, accountId: string, path: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.deleteFolder(this.engineAccount(a), path)
  }
  async markAllSeen(auth: AuthContext, accountId: string, folder: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.markAllSeen(this.engineAccount(a), folder)
  }
  async emptyFolder(auth: AuthContext, accountId: string, folder: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.emptyFolder(this.engineAccount(a), folder)
  }

  // ---------- operacje masowe ----------

  async bulkFlag(auth: AuthContext, accountId: string, folder: string, uids: number[], flag: string, value: boolean) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.bulkFlag(this.engineAccount(a), folder, uids, flag, value)
  }
  async bulkMove(auth: AuthContext, accountId: string, folder: string, uids: number[], dest: string) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.bulkMove(this.engineAccount(a), folder, uids, dest)
  }
  async bulkDelete(auth: AuthContext, accountId: string, folder: string, uids: number[]) {
    const a = await this.loadAccount(auth, accountId)
    return this.imap.bulkDelete(this.engineAccount(a), folder, uids)
  }

  // ---------- preferencje (model Pref, scope po userId+tenantId) ----------

  async getPrefs(auth: AuthContext) {
    const row = await this.prisma.pref.findUnique({ where: { userId: auth.userId } })
    if (!row || row.tenantId !== auth.tenantId) return {}
    return row.data
  }

  async setPrefs(auth: AuthContext, data: unknown) {
    const payload = (data && typeof data === 'object' ? data : {}) as object
    await this.prisma.pref.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, tenantId: auth.tenantId, data: payload as any },
      update: { data: payload as any },
    })
    return { ok: true }
  }
}
