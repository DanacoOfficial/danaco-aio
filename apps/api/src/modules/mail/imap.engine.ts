// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { Injectable, Logger } from '@nestjs/common'
import { ImapFlow, type ListResponse } from 'imapflow'
import { simpleParser, type AddressObject } from 'mailparser'

/**
 * Silnik IMAP (migracja z danaco-mail/server/src/mail/imap.ts) z naprawami z audytu:
 *  - pula połączeń per-konto z serializacją (lock) + idle timeout,
 *  - paginacja listy wiadomości PO UID (posortowane malejąco), NIE po numerach sekwencyjnych,
 *  - twarde timeouty ImapFlow + Promise.race wokół każdej operacji,
 *  - 1x retry/reconnect dla błędów przejściowych,
 *  - Logger (nest) loguje błędy po stronie serwera; do klienta wychodzi tylko ogólny komunikat (rzucamy ImapError).
 *
 * Konto opisuje EngineAccount (konfiguracja + odszyfrowane hasło). Tenant-scoping i deszyfrowanie
 * sekretu są w MailService — silnik jest celowo bezstanowy względem bazy/tenanta (testowalność).
 */

/** Konfiguracja połączenia IMAP używana przez silnik (hasło już odszyfrowane). */
export interface EngineAccount {
  /** Klucz puli — w praktyce `${tenantId}:${accountId}` (izolacja połączeń per tenant). */
  poolKey: string
  email: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  username: string
  password: string
}

/** Ogólny błąd silnika IMAP — bez surowych komunikatów dostawcy w treści wystawianej klientowi. */
export class ImapError extends Error {
  constructor(public readonly code = 'imap_error') {
    super(code)
    this.name = 'ImapError'
  }
}

export interface FolderInfo {
  path: string
  name: string
  delimiter: string
  specialUse: string | null
  subscribed: boolean
  messages: number | null
  unseen: number | null
}

export interface EnvelopeAddr {
  name: string
  address: string
}

export interface MessageEnvelope {
  uid: number
  subject: string
  from: EnvelopeAddr[]
  fromText: string
  to: EnvelopeAddr[]
  date: string | null
  flags: string[]
  seen: boolean
  flagged: boolean
  answered: boolean
  draft: boolean
  size: number
  hasAttachments: boolean
}

export interface MessageList {
  total: number
  offset: number
  limit: number
  messages: MessageEnvelope[]
}

const IMAP_TIMEOUTS = { socketTimeout: 60_000, greetingTimeout: 15_000, connectionTimeout: 15_000 } as const
const IDLE_MS = 120_000
/** Twardy timeout pojedynczej operacji (Promise.race) — ochrona przed zawieszeniem socketu. */
const OP_TIMEOUT_MS = 90_000

interface Pooled {
  client: ImapFlow
  idle: NodeJS.Timeout | null
}

/** Mapowanie koperty — eksportowane do testów jednostkowych. */
export function mapEnvelope(m: any): MessageEnvelope {
  const env = m.envelope || {}
  const flags: Set<string> = m.flags instanceof Set ? m.flags : new Set<string>(m.flags || [])
  const from = addrList(env.from)
  return {
    uid: m.uid,
    subject: env.subject || '(bez tematu)',
    from,
    fromText: from[0] ? from[0].name || from[0].address : '',
    to: addrList(env.to),
    date:
      (env.date instanceof Date ? env.date.toISOString() : env.date) ||
      (m.internalDate instanceof Date ? m.internalDate.toISOString() : m.internalDate) ||
      null,
    flags: Array.from(flags),
    seen: flags.has('\\Seen'),
    flagged: flags.has('\\Flagged'),
    answered: flags.has('\\Answered'),
    draft: flags.has('\\Draft'),
    size: m.size || 0,
    hasAttachments: hasAttachments(m.bodyStructure),
  }
}

/** Paginacja po posortowanej malejąco tablicy UID (czysta funkcja — testowalna bez IMAP). */
export function paginateUids(uids: number[], offset: number, limit: number): number[] {
  const sorted = [...uids].sort((a, b) => b - a)
  return sorted.slice(offset, offset + limit)
}

function fmtAddr(a: any): EnvelopeAddr {
  return { name: a?.name || '', address: a?.address || '' }
}
function addrList(list: any): EnvelopeAddr[] {
  return Array.isArray(list) ? list.map(fmtAddr) : []
}
function fromAddressObject(ao?: AddressObject | AddressObject[]): EnvelopeAddr[] {
  if (!ao) return []
  const arr = Array.isArray(ao) ? ao : [ao]
  const out: EnvelopeAddr[] = []
  for (const a of arr) for (const v of a.value || []) out.push({ name: v.name || '', address: v.address || '' })
  return out
}
function hasAttachments(node: any): boolean {
  if (!node) return false
  if (node.disposition && String(node.disposition).toLowerCase() === 'attachment') return true
  if (Array.isArray(node.childNodes)) return node.childNodes.some(hasAttachments)
  return false
}

const FETCH_LIST = { uid: true, envelope: true, flags: true, internalDate: true, size: true, bodyStructure: true } as const

/** Heurystyka: czy błąd jest przejściowy (warto 1x ponowić z nowym połączeniem). */
function isTransient(e: any): boolean {
  const code = String(e?.code || '')
  const msg = String(e?.message || e || '').toLowerCase()
  return (
    ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ECONNABORTED', 'ENOTCONN', 'EAI_AGAIN', 'ECONNREFUSED'].includes(code) ||
    msg.includes('timeout') ||
    msg.includes('connection') ||
    msg.includes('closed') ||
    msg.includes('not usable') ||
    msg.includes('disconnected')
  )
}

@Injectable()
export class ImapEngine {
  private readonly logger = new Logger(ImapEngine.name)
  private readonly pool = new Map<string, Pooled>()
  private readonly locks = new Map<string, Promise<unknown>>()

  private buildClient(a: EngineAccount): ImapFlow {
    return new ImapFlow({
      host: a.imapHost,
      port: a.imapPort,
      secure: a.imapSecure,
      auth: { user: a.username, pass: a.password },
      logger: false,
      emitLogs: false,
      clientInfo: { name: 'Danaco AiO', vendor: 'Danaco Group' },
      ...IMAP_TIMEOUTS,
    })
  }

  private async ensure(a: EngineAccount): Promise<Pooled> {
    const cur = this.pool.get(a.poolKey)
    if (cur && cur.client.usable) return cur
    if (cur) {
      try {
        await cur.client.logout()
      } catch {
        /* ignore */
      }
      if (cur.idle) clearTimeout(cur.idle)
      this.pool.delete(a.poolKey)
    }
    const client = this.buildClient(a)
    await this.race(client.connect(), 'connect')
    const p: Pooled = { client, idle: null }
    this.pool.set(a.poolKey, p)
    return p
  }

  private touch(p: Pooled, key: string) {
    if (p.idle) clearTimeout(p.idle)
    p.idle = setTimeout(async () => {
      try {
        await p.client.logout()
      } catch {
        /* ignore */
      }
      this.pool.delete(key)
    }, IDLE_MS)
    // nie blokuj zamknięcia procesu na timerze idle
    if (typeof p.idle.unref === 'function') p.idle.unref()
  }

  private drop(key: string) {
    const p = this.pool.get(key)
    if (!p) return
    if (p.idle) clearTimeout(p.idle)
    this.pool.delete(key)
    p.client.logout().catch(() => {})
  }

  /** Promise.race z twardym timeoutem — zabezpieczenie przed zawieszonym socketem. */
  private async race<T>(op: Promise<T>, label: string, ms = OP_TIMEOUT_MS): Promise<T> {
    let timer: NodeJS.Timeout
    const guard = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`imap_timeout:${label}`)), ms)
      if (typeof timer.unref === 'function') timer.unref()
    })
    try {
      return await Promise.race([op, guard])
    } finally {
      clearTimeout(timer!)
    }
  }

  /**
   * Serializacja operacji per-konto (lock) + reużycie połączenia z puli + 1x retry/reconnect.
   * Na trwałym błędzie loguje po stronie serwera i rzuca ImapError (ogólny komunikat dla klienta).
   */
  async withImap<T>(a: EngineAccount, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
    const prev = this.locks.get(a.poolKey) || Promise.resolve()
    let release!: () => void
    const gate = new Promise<void>((r) => {
      release = r
    })
    // chained = poprzednia operacja, potem ta (serializacja per-konto)
    const chained = prev.then(() => gate)
    this.locks.set(a.poolKey, chained)
    await prev.catch(() => {})

    try {
      return await this.runWithRetry(a, fn)
    } catch (e) {
      this.logger.error(`IMAP ${a.email} (${a.poolKey}): ${String((e as any)?.message || e)}`)
      throw e instanceof ImapError ? e : new ImapError()
    } finally {
      release()
      // jeśli to była ostatnia operacja w kolejce, sprzątnij wpis locka (uniknij wycieku Map)
      if (this.locks.get(a.poolKey) === chained) this.locks.delete(a.poolKey)
    }
  }

  private async runWithRetry<T>(a: EngineAccount, fn: (c: ImapFlow) => Promise<T>): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const p = await this.ensure(a)
      try {
        const r = await this.race(fn(p.client), 'op')
        this.touch(p, a.poolKey)
        return r
      } catch (e) {
        this.drop(a.poolKey)
        if (attempt === 0 && isTransient(e)) {
          this.logger.warn(`IMAP ${a.email}: błąd przejściowy, ponawiam (${String((e as any)?.message || e)})`)
          continue
        }
        throw e
      }
    }
    throw new ImapError()
  }

  private async specialFolder(c: ImapFlow, use: string): Promise<string | null> {
    const list = await c.list()
    return list.find((f: ListResponse) => f.specialUse === use)?.path || null
  }

  // ---------- operacje ----------

  async listFolders(a: EngineAccount): Promise<FolderInfo[]> {
    return this.withImap(a, async (c) => {
      const list = await c.list()
      const out: FolderInfo[] = []
      for (const f of list) {
        const noselect = (f.flags as Set<string> | undefined)?.has('\\Noselect')
        let messages: number | null = null
        let unseen: number | null = null
        if (!noselect) {
          try {
            const st = await c.status(f.path, { messages: true, unseen: true })
            messages = st.messages ?? null
            unseen = st.unseen ?? null
          } catch {
            /* ignore — folder bez statusu */
          }
        }
        out.push({
          path: f.path,
          name: f.name,
          delimiter: f.delimiter || '/',
          specialUse: f.specialUse || null,
          subscribed: f.subscribed !== false,
          messages,
          unseen,
        })
      }
      return out
    })
  }

  /**
   * Lista wiadomości z paginacją PO UID (naprawa audytu K-?: dawniej paginowano po numerach
   * sekwencyjnych, co przy zmianach skrzynki dawało przesunięcia/duplikaty).
   * Pobieramy pełen zbiór UID, sortujemy malejąco, paginujemy tablicę, potem fetch tylko strony.
   */
  async listMessages(
    a: EngineAccount,
    folder: string,
    opts: { limit?: number; offset?: number; search?: string } = {},
  ): Promise<MessageList> {
    const limit = Math.min(Math.max(opts.limit || 50, 1), 200)
    const offset = Math.max(opts.offset || 0, 0)
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        let allUids: number[]
        const q = opts.search?.trim()
        if (q) {
          const found = (await c.search({ or: [{ subject: q }, { from: q }, { to: q }, { body: q }] }, { uid: true })) as
            | number[]
            | false
          allUids = found || []
        } else {
          // zbiór wszystkich UID w folderze (sortowanie i paginacja po UID, nie po seq)
          const found = (await c.search({ all: true }, { uid: true })) as number[] | false
          allUids = found || []
        }
        const total = allUids.length
        if (!total) return { total: 0, offset, limit, messages: [] }

        const page = paginateUids(allUids, offset, limit)
        const items: MessageEnvelope[] = []
        if (page.length) {
          for await (const m of c.fetch(page.join(','), FETCH_LIST, { uid: true })) items.push(mapEnvelope(m))
        }
        items.sort((x, y) => y.uid - x.uid)
        return { total, offset, limit, messages: items }
      } finally {
        lock.release()
      }
    })
  }

  async getMessage(a: EngineAccount, folder: string, uid: number, markSeen = true) {
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        const msg = await c.fetchOne(String(uid), { uid: true, source: true, flags: true }, { uid: true })
        if (!msg || !msg.source) throw new ImapError('not_found')
        const parsed = await simpleParser(msg.source as Buffer)
        const flags = (msg.flags as Set<string>) || new Set<string>()
        if (markSeen && !flags.has('\\Seen')) {
          try {
            await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })
          } catch {
            /* ignore */
          }
        }
        return {
          uid,
          subject: parsed.subject || '(bez tematu)',
          from: fromAddressObject(parsed.from),
          to: fromAddressObject(parsed.to),
          cc: fromAddressObject(parsed.cc),
          date: parsed.date ? parsed.date.toISOString() : null,
          messageId: parsed.messageId || null,
          inReplyTo: parsed.inReplyTo || null,
          references: Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : [],
          html: parsed.html || null,
          text: parsed.text || null,
          flags: Array.from(flags),
          attachments: (parsed.attachments || []).map((att, i) => ({
            index: i,
            filename: att.filename || `zalacznik-${i + 1}`,
            contentType: att.contentType || 'application/octet-stream',
            size: att.size || (att.content ? (att.content as Buffer).length : 0),
            cid: att.cid || null,
            inline: att.contentDisposition === 'inline',
          })),
        }
      } finally {
        lock.release()
      }
    })
  }

  async getAttachment(a: EngineAccount, folder: string, uid: number, index: number) {
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        const msg = await c.fetchOne(String(uid), { uid: true, source: true }, { uid: true })
        if (!msg || !msg.source) throw new ImapError('not_found')
        const parsed = await simpleParser(msg.source as Buffer)
        const att = (parsed.attachments || [])[index]
        if (!att) throw new ImapError('attachment_not_found')
        return {
          filename: att.filename || `zalacznik-${index + 1}`,
          contentType: att.contentType || 'application/octet-stream',
          content: att.content as Buffer,
        }
      } finally {
        lock.release()
      }
    })
  }

  async setFlag(a: EngineAccount, folder: string, uid: number, flag: string, value: boolean) {
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        if (value) await c.messageFlagsAdd(String(uid), [flag], { uid: true })
        else await c.messageFlagsRemove(String(uid), [flag], { uid: true })
        return { ok: true }
      } finally {
        lock.release()
      }
    })
  }

  async moveMessage(a: EngineAccount, src: string, uid: number, dest: string) {
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(src)
      try {
        await c.messageMove(String(uid), dest, { uid: true })
        return { moved: true, to: dest }
      } finally {
        lock.release()
      }
    })
  }

  async deleteMessage(a: EngineAccount, folder: string, uid: number) {
    return this.withImap(a, async (c) => {
      const trash = await this.specialFolder(c, '\\Trash')
      const lock = await c.getMailboxLock(folder)
      try {
        if (trash && trash !== folder) {
          await c.messageMove(String(uid), trash, { uid: true })
          return { moved: true, to: trash }
        }
        await c.messageDelete(String(uid), { uid: true })
        return { deleted: true }
      } finally {
        lock.release()
      }
    })
  }

  // ---------- operacje na folderach ----------

  async createFolder(a: EngineAccount, path: string) {
    return this.withImap(a, async (c) => {
      await c.mailboxCreate(path)
      return { ok: true, path }
    })
  }

  async renameFolder(a: EngineAccount, path: string, newPath: string) {
    return this.withImap(a, async (c) => {
      await c.mailboxRename(path, newPath)
      return { ok: true, path: newPath }
    })
  }

  async deleteFolder(a: EngineAccount, path: string) {
    return this.withImap(a, async (c) => {
      await c.mailboxDelete(path)
      return { ok: true }
    })
  }

  async markAllSeen(a: EngineAccount, folder: string) {
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        await c.messageFlagsAdd('1:*', ['\\Seen'])
        return { ok: true }
      } finally {
        lock.release()
      }
    })
  }

  async emptyFolder(a: EngineAccount, folder: string) {
    return this.withImap(a, async (c) => {
      const trash = await this.specialFolder(c, '\\Trash')
      const lock = await c.getMailboxLock(folder)
      try {
        if (trash && trash !== folder) {
          try {
            await c.messageMove('1:*', trash)
            return { moved: true }
          } catch {
            /* fallthrough do delete */
          }
        }
        await c.messageDelete('1:*')
        return { deleted: true }
      } finally {
        lock.release()
      }
    })
  }

  async bulkFlag(a: EngineAccount, folder: string, uids: number[], flag: string, value: boolean) {
    if (!uids.length) return { ok: true }
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        const s = uids.join(',')
        if (value) await c.messageFlagsAdd(s, [flag], { uid: true })
        else await c.messageFlagsRemove(s, [flag], { uid: true })
        return { ok: true }
      } finally {
        lock.release()
      }
    })
  }

  async bulkMove(a: EngineAccount, folder: string, uids: number[], dest: string) {
    if (!uids.length) return { ok: true }
    return this.withImap(a, async (c) => {
      const lock = await c.getMailboxLock(folder)
      try {
        await c.messageMove(uids.join(','), dest, { uid: true })
        return { ok: true, to: dest }
      } finally {
        lock.release()
      }
    })
  }

  async bulkDelete(a: EngineAccount, folder: string, uids: number[]) {
    if (!uids.length) return { ok: true }
    return this.withImap(a, async (c) => {
      const trash = await this.specialFolder(c, '\\Trash')
      const lock = await c.getMailboxLock(folder)
      try {
        const s = uids.join(',')
        if (trash && trash !== folder) {
          await c.messageMove(s, trash, { uid: true })
          return { moved: true, to: trash }
        }
        await c.messageDelete(s, { uid: true })
        return { deleted: true }
      } finally {
        lock.release()
      }
    })
  }

  /** Test połączenia IMAP — własne, ulotne połączenie (NIE z puli), z twardym timeoutem. */
  async testConnection(a: EngineAccount): Promise<{ ok: true; folders: number }> {
    const client = this.buildClient(a)
    try {
      await this.race(client.connect(), 'connect')
      const list = await this.race(client.list(), 'list')
      return { ok: true, folders: list.length }
    } catch (e) {
      this.logger.warn(`IMAP test ${a.email}: ${String((e as any)?.message || e)}`)
      throw e instanceof ImapError ? e : new ImapError('imap_test_failed')
    } finally {
      try {
        await client.logout()
      } catch {
        /* ignore */
      }
    }
  }

  /** Dołącza surową wiadomość do folderu specjalnego (Sent/Drafts). Używane przez SmtpEngine. */
  async appendToSpecial(a: EngineAccount, use: string, nameRe: RegExp, raw: Buffer, flags: string[]) {
    return this.withImap(a, async (c) => {
      const list = await c.list()
      const target =
        list.find((f) => f.specialUse === use)?.path || list.find((f) => nameRe.test(f.name))?.path
      if (target) await c.append(target, raw, flags)
      return { ok: true, target: target || null }
    })
  }
}
