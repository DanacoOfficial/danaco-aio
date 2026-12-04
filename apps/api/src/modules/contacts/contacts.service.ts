// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import type { Contact } from '@prisma/client'
import { z } from 'zod'
import { PrismaService } from '../../core/prisma.service.js'
import type { AuthContext } from '../../tenancy/types.js'
import {
  contactCreateSchema,
  contactExportQuerySchema,
  contactImportSchema,
  contactListQuerySchema,
  contactUpdateSchema,
} from './dto.js'
import { generateVcards, parseVcards, type VcardSource } from './vcard.js'

/**
 * ContactsService — logika modułu Kontakty / CRM.
 * KRYTYCZNE: każde zapytanie domenowe scopowane po tenantId (izolacja multi-tenant).
 * Kontakty są współdzielone w obrębie tenanta (CRM), atrybucja właściciela przez ownerId.
 * emails/phones/tags przechowywane jako tablice JSON (kolumny Json w Prisma).
 */
@Injectable()
export class ContactsService {
  private readonly logger = new Logger(ContactsService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Walidacja zod -> spójny 400 (zamiast 500 z surowym ZodError). */
  private parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
    const r = schema.safeParse(input)
    if (!r.success) throw new BadRequestException({ error: 'invalid', detail: r.error.flatten() })
    return r.data
  }

  /** Pobiera kontakt SCOPOWANY po tenantId; 404 gdy obcy/nieistniejący. */
  private async loadContact(auth: AuthContext, contactId: string): Promise<Contact> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, tenantId: auth.tenantId },
    })
    if (!contact) throw new NotFoundException({ error: 'contact_not_found' })
    return contact
  }

  /** Normalizuje pole JSON z bazy do tablicy stringów (deduplikacja, bez pustych). */
  private toArray(v: unknown): string[] {
    if (!Array.isArray(v)) return []
    const out: string[] = []
    for (const x of v) {
      if (typeof x === 'string') {
        const t = x.trim()
        if (t && !out.includes(t)) out.push(t)
      }
    }
    return out
  }

  /** Publiczny kształt kontaktu (daty jako ISO, tablice znormalizowane). */
  private publicContact(c: Contact) {
    return {
      id: c.id,
      ownerId: c.ownerId,
      displayName: c.displayName,
      firstName: c.firstName,
      lastName: c.lastName,
      org: c.org,
      title: c.title,
      emails: this.toArray(c.emails),
      phones: this.toArray(c.phones),
      tags: this.toArray(c.tags),
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }
  }

  /**
   * Wybór kontaktów wg filtrów. Scope: tenantId (krytyczne).
   * displayName/org filtrowane na poziomie bazy (contains, bez rozróżniania wielkości liter);
   * dopasowanie po e-mailu robione w pamięci (emails to kolumna Json — brak przenośnego filtra).
   * tag filtruje po obecności w tablicy tags (w pamięci, z tego samego powodu).
   */
  private async selectContacts(
    auth: AuthContext,
    opts: { q?: string; tag?: string },
  ): Promise<Contact[]> {
    const q = opts.q?.trim()
    const tag = opts.tag?.trim()

    // Filtr DB po polach skalarnych; dla ?q łączymy displayName/org (email dofiltrujemy w pamięci).
    const where: Record<string, unknown> = { tenantId: auth.tenantId }
    if (q) {
      where.OR = [
        { displayName: { contains: q, mode: 'insensitive' } },
        { org: { contains: q, mode: 'insensitive' } },
      ]
    }

    let rows = await this.prisma.contact.findMany({
      where,
      orderBy: [{ displayName: 'asc' }, { createdAt: 'asc' }],
    })

    // Jeśli ?q podane: dołącz też kontakty z dopasowaniem w e-mailu (osobne zapytanie scoped),
    // bo kolumny Json nie da się przenośnie filtrować w WHERE.
    if (q) {
      const ql = q.toLowerCase()
      const all = await this.prisma.contact.findMany({ where: { tenantId: auth.tenantId } })
      const byEmail = all.filter((c) =>
        this.toArray(c.emails).some((e) => e.toLowerCase().includes(ql)),
      )
      const seen = new Set(rows.map((r) => r.id))
      for (const c of byEmail) if (!seen.has(c.id)) rows.push(c)
      rows.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pl'))
    }

    if (tag) {
      const tl = tag.toLowerCase()
      rows = rows.filter((c) => this.toArray(c.tags).some((t) => t.toLowerCase() === tl))
    }

    return rows
  }

  // ---------- CRUD ----------

  async list(auth: AuthContext, query: unknown) {
    const q = this.parse(contactListQuerySchema, query)
    const all = await this.selectContacts(auth, { q: q.q, tag: q.tag })
    const total = all.length
    const page = all.slice(q.offset, q.offset + q.limit)
    return {
      contacts: page.map((c) => this.publicContact(c)),
      total,
      limit: q.limit,
      offset: q.offset,
    }
  }

  async get(auth: AuthContext, contactId: string) {
    const contact = await this.loadContact(auth, contactId)
    return { contact: this.publicContact(contact) }
  }

  async create(auth: AuthContext, body: unknown) {
    const data = this.parse(contactCreateSchema, body)
    const contact = await this.prisma.contact.create({
      data: {
        tenantId: auth.tenantId,
        ownerId: auth.userId,
        displayName: data.displayName,
        firstName: data.firstName ?? null,
        lastName: data.lastName ?? null,
        org: data.org ?? null,
        title: data.title ?? null,
        emails: this.toArray(data.emails),
        phones: this.toArray(data.phones),
        tags: this.toArray(data.tags),
        notes: data.notes ?? null,
      },
    })
    return { contact: this.publicContact(contact) }
  }

  async update(auth: AuthContext, contactId: string, body: unknown) {
    await this.loadContact(auth, contactId)
    const data = this.parse(contactUpdateSchema, body)

    const contact = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
        ...(data.firstName !== undefined ? { firstName: data.firstName ?? null } : {}),
        ...(data.lastName !== undefined ? { lastName: data.lastName ?? null } : {}),
        ...(data.org !== undefined ? { org: data.org ?? null } : {}),
        ...(data.title !== undefined ? { title: data.title ?? null } : {}),
        ...(data.emails !== undefined ? { emails: this.toArray(data.emails) } : {}),
        ...(data.phones !== undefined ? { phones: this.toArray(data.phones) } : {}),
        ...(data.tags !== undefined ? { tags: this.toArray(data.tags) } : {}),
        ...(data.notes !== undefined ? { notes: data.notes ?? null } : {}),
      },
    })
    return { contact: this.publicContact(contact) }
  }

  async remove(auth: AuthContext, contactId: string) {
    await this.loadContact(auth, contactId)
    await this.prisma.contact.delete({ where: { id: contactId } })
    return { ok: true }
  }

  // ---------- import / eksport vCard ----------

  /**
   * Import vCard 3.0/4.0. Parsuje karty i zapisuje jako kontakty (scope tenantId).
   * Karty bez displayName/treści są pomijane. Zwraca liczbę zaimportowanych/pominiętych.
   */
  async importVcard(auth: AuthContext, body: unknown) {
    const data = this.parse(contactImportSchema, body)
    let parsed: ReturnType<typeof parseVcards>
    try {
      parsed = parseVcards(data.vcard)
    } catch (e) {
      this.logger.warn(`Błąd parsowania vCard: ${(e as Error).message}`)
      throw new BadRequestException({ error: 'vcard_parse_failed' })
    }

    if (parsed.length === 0) {
      return { imported: 0, skipped: 0, contacts: [] }
    }

    const created: ReturnType<ContactsService['publicContact']>[] = []
    let skipped = 0
    for (const p of parsed) {
      if (!p.displayName) {
        skipped++
        continue
      }
      const contact = await this.prisma.contact.create({
        data: {
          tenantId: auth.tenantId,
          ownerId: auth.userId,
          displayName: p.displayName,
          firstName: p.firstName ?? null,
          lastName: p.lastName ?? null,
          org: p.org ?? null,
          title: p.title ?? null,
          emails: this.toArray(p.emails),
          phones: this.toArray(p.phones),
          tags: this.toArray(p.tags),
          notes: p.notes ?? null,
        },
      })
      created.push(this.publicContact(contact))
    }

    return { imported: created.length, skipped, contacts: created }
  }

  /**
   * Eksport vCard 3.0 dla kontaktów tenanta (z opcjonalnym filtrem ?q/?tag).
   * Zwraca treść .vcf i sugerowaną nazwę pliku — kontroler ustawia nagłówki pobierania.
   */
  async exportVcard(auth: AuthContext, query: unknown): Promise<{ filename: string; vcard: string }> {
    const q = this.parse(contactExportQuerySchema, query)
    const rows = await this.selectContacts(auth, { q: q.q, tag: q.tag })
    const sources: VcardSource[] = rows.map((c) => ({
      displayName: c.displayName,
      firstName: c.firstName,
      lastName: c.lastName,
      org: c.org,
      title: c.title,
      emails: this.toArray(c.emails),
      phones: this.toArray(c.phones),
      tags: this.toArray(c.tags),
      notes: c.notes,
    }))
    return { filename: 'kontakty.vcf', vcard: generateVcards(sources) }
  }
}
