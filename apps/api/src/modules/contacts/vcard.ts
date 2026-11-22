// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Prosty parser/generator vCard (3.0/4.0) bez zewnętrznych zależności.
 *
 * Zakres MVP — pokrywa najczęstsze pola wizytówki:
 *   FN (displayName), N (firstName/lastName), ORG, TITLE, EMAIL, TEL, NOTE, CATEGORIES (tags).
 * Obsługa:
 *   - rozwijanie złamanych linii (line folding: kontynuacja zaczyna się od spacji/taba),
 *   - parametry property (TYPE=...; itd.) oddzielone ';' przed ':',
 *   - dekodowanie wartości CATEGORIES rozdzielonych przecinkiem,
 *   - escaping vCard (\\n, \\,, \\;, \\\\) w obie strony,
 *   - wiele kart w jednym wejściu (BEGIN:VCARD ... END:VCARD).
 */

/** Znormalizowany kontakt po sparsowaniu vCard (kształt zgodny z modelem Contact). */
export interface ParsedContact {
  displayName: string
  firstName?: string
  lastName?: string
  org?: string
  title?: string
  emails: string[]
  phones: string[]
  tags: string[]
  notes?: string
}

/** Dane potrzebne do wygenerowania vCard z kontaktu. */
export interface VcardSource {
  displayName: string
  firstName?: string | null
  lastName?: string | null
  org?: string | null
  title?: string | null
  emails?: unknown
  phones?: unknown
  tags?: unknown
  notes?: string | null
}

interface RawLine {
  name: string
  params: Record<string, string[]>
  value: string
}

/** Odwija złamane linie (RFC 6350 §3.2): linia zaczynająca się od spacji/taba to kontynuacja. */
function unfold(text: string): string[] {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const out: string[] = []
  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && out.length > 0) {
      out[out.length - 1] += line.slice(1)
    } else {
      out.push(line)
    }
  }
  return out
}

/** Dzieli linię "NAME;PARAM=VAL:VALUE" na nazwę, parametry i surową wartość. */
function parseLine(line: string): RawLine | null {
  const colon = line.indexOf(':')
  if (colon < 0) return null
  const head = line.slice(0, colon)
  const value = line.slice(colon + 1)

  const headParts = splitUnescaped(head, ';')
  const nameToken = headParts.shift() ?? ''
  // Nazwa property może mieć prefiks grupy "item1.EMAIL" — bierzemy ostatni segment.
  const name = (nameToken.split('.').pop() ?? nameToken).trim().toUpperCase()

  const params: Record<string, string[]> = {}
  for (const p of headParts) {
    const eq = p.indexOf('=')
    if (eq < 0) {
      // Forma skrócona vCard 2.1 (np. ";HOME;VOICE") — traktuj jako TYPE.
      const key = 'TYPE'
      ;(params[key] ||= []).push(p.trim().toUpperCase())
    } else {
      const key = p.slice(0, eq).trim().toUpperCase()
      const vals = p.slice(eq + 1).split(',').map((v) => v.trim())
      ;(params[key] ||= []).push(...vals)
    }
  }
  return { name, params, value }
}

/** Dzieli string po separatorze, ignorując sekwencje poprzedzone backslashem. */
function splitUnescaped(input: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === '\\' && i + 1 < input.length) {
      cur += ch + input[i + 1]
      i++
      continue
    }
    if (ch === sep) {
      out.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur)
  return out
}

/** Odwraca escaping vCard wartości tekstowej. */
function unescapeValue(v: string): string {
  let out = ''
  for (let i = 0; i < v.length; i++) {
    const ch = v[i]
    if (ch === '\\' && i + 1 < v.length) {
      const next = v[i + 1]
      if (next === 'n' || next === 'N') out += '\n'
      else out += next // \, \; \\ i inne
      i++
    } else {
      out += ch
    }
  }
  return out
}

/** Escapuje wartość tekstową do zapisu w vCard. */
function escapeValue(v: string): string {
  return v
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

/**
 * Parsuje wejście vCard (jedna lub wiele kart) do listy kontaktów.
 * Karty bez FN otrzymują displayName z N (imię+nazwisko) lub pierwszego e-maila;
 * całkiem puste karty są pomijane.
 */
export function parseVcards(input: string): ParsedContact[] {
  if (!input || !input.trim()) return []
  const lines = unfold(input)
  const contacts: ParsedContact[] = []

  let cur: ParsedContact | null = null
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    const upper = line.toUpperCase()

    if (upper === 'BEGIN:VCARD') {
      cur = { displayName: '', emails: [], phones: [], tags: [] }
      continue
    }
    if (upper === 'END:VCARD') {
      if (cur) {
        const finalized = finalizeContact(cur)
        if (finalized) contacts.push(finalized)
      }
      cur = null
      continue
    }
    if (!cur) continue

    const parsed = parseLine(line)
    if (!parsed) continue
    applyProperty(cur, parsed)
  }

  return contacts
}

function applyProperty(c: ParsedContact, line: RawLine): void {
  switch (line.name) {
    case 'FN':
      c.displayName = unescapeValue(line.value).trim()
      break
    case 'N': {
      // N: Nazwisko;Imię;Drugie;Prefiks;Sufiks
      const parts = splitUnescaped(line.value, ';').map((p) => unescapeValue(p).trim())
      c.lastName = parts[0] || undefined
      c.firstName = parts[1] || undefined
      break
    }
    case 'ORG': {
      // ORG: Firma;Dział — bierzemy pierwszy segment jako nazwę firmy.
      const parts = splitUnescaped(line.value, ';').map((p) => unescapeValue(p).trim())
      c.org = parts.filter(Boolean).join(', ') || undefined
      break
    }
    case 'TITLE':
      c.title = unescapeValue(line.value).trim() || undefined
      break
    case 'EMAIL': {
      const v = unescapeValue(line.value).trim()
      if (v && !c.emails.includes(v)) c.emails.push(v)
      break
    }
    case 'TEL': {
      const v = unescapeValue(line.value).trim()
      if (v && !c.phones.includes(v)) c.phones.push(v)
      break
    }
    case 'NOTE':
      c.notes = unescapeValue(line.value)
      break
    case 'CATEGORIES': {
      const cats = splitUnescaped(line.value, ',').map((t) => unescapeValue(t).trim()).filter(Boolean)
      for (const t of cats) if (!c.tags.includes(t)) c.tags.push(t)
      break
    }
    default:
      break
  }
}

/** Uzupełnia displayName fallbackiem i odrzuca puste karty. */
function finalizeContact(c: ParsedContact): ParsedContact | null {
  if (!c.displayName) {
    const fromName = [c.firstName, c.lastName].filter(Boolean).join(' ').trim()
    c.displayName = fromName || c.emails[0] || c.org || ''
  }
  const empty =
    !c.displayName && !c.firstName && !c.lastName && !c.org && !c.title &&
    c.emails.length === 0 && c.phones.length === 0 && c.tags.length === 0 && !c.notes
  if (empty) return null
  // displayName jest wymagany w modelu — jeśli nadal pusty, pomijamy kartę.
  if (!c.displayName) return null
  return c
}

/** Normalizuje pole JSON (Json w Prisma) do tablicy stringów. */
function toStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string' && x.length > 0)
}

/** Generuje pojedynczą kartę vCard 3.0 z kontaktu. */
export function generateVcard(src: VcardSource): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0']

  lines.push('FN:' + escapeValue(src.displayName || ''))

  const last = src.lastName ? escapeValue(src.lastName) : ''
  const first = src.firstName ? escapeValue(src.firstName) : ''
  if (last || first) lines.push(`N:${last};${first};;;`)

  if (src.org) lines.push('ORG:' + escapeValue(src.org))
  if (src.title) lines.push('TITLE:' + escapeValue(src.title))

  for (const email of toStringArray(src.emails)) {
    lines.push('EMAIL;TYPE=INTERNET:' + escapeValue(email))
  }
  for (const phone of toStringArray(src.phones)) {
    lines.push('TEL:' + escapeValue(phone))
  }

  const tags = toStringArray(src.tags)
  if (tags.length) lines.push('CATEGORIES:' + tags.map(escapeValue).join(','))

  if (src.notes) lines.push('NOTE:' + escapeValue(src.notes))

  lines.push('END:VCARD')
  // CRLF zgodnie z RFC 6350.
  return lines.join('\r\n') + '\r\n'
}

/** Generuje vCard dla wielu kontaktów (sklejone karty). */
export function generateVcards(items: VcardSource[]): string {
  return items.map(generateVcard).join('')
}
