// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
import { describe, it, expect } from 'vitest'
import { generateVcard, generateVcards, parseVcards } from './vcard.js'

describe('parser vCard', () => {
  it('parsuje kartę 3.0 z podstawowymi polami', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Jan Kowalski',
      'N:Kowalski;Jan;;;',
      'ORG:Danaco Sp. z o.o.',
      'TITLE:Prawnik',
      'EMAIL;TYPE=INTERNET:jan@danaco.pl',
      'TEL;TYPE=CELL:+48 600 100 200',
      'CATEGORIES:VIP,Klient',
      'NOTE:Notatka testowa',
      'END:VCARD',
    ].join('\r\n')

    const [c] = parseVcards(vcf)
    expect(c.displayName).toBe('Jan Kowalski')
    expect(c.firstName).toBe('Jan')
    expect(c.lastName).toBe('Kowalski')
    expect(c.org).toBe('Danaco Sp. z o.o.')
    expect(c.title).toBe('Prawnik')
    expect(c.emails).toEqual(['jan@danaco.pl'])
    expect(c.phones).toEqual(['+48 600 100 200'])
    expect(c.tags).toEqual(['VIP', 'Klient'])
    expect(c.notes).toBe('Notatka testowa')
  })

  it('parsuje wiele kart i wiele e-maili/telefonów', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:4.0',
      'FN:Anna Nowak',
      'EMAIL:anna@firma.pl',
      'EMAIL:a.nowak@gmail.com',
      'TEL:+48111222333',
      'TEL:+48444555666',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Piotr Zieliński',
      'END:VCARD',
    ].join('\n')

    const list = parseVcards(vcf)
    expect(list).toHaveLength(2)
    expect(list[0].emails).toEqual(['anna@firma.pl', 'a.nowak@gmail.com'])
    expect(list[0].phones).toHaveLength(2)
    expect(list[1].displayName).toBe('Piotr Zieliński')
  })

  it('odwija złamane linie (line folding)', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Bardzo Dlugie',
      'NOTE:To jest dluga ',
      ' notatka kontynuowana',
      'END:VCARD',
    ].join('\r\n')
    const [c] = parseVcards(vcf)
    expect(c.notes).toBe('To jest dluga notatka kontynuowana')
  })

  it('dekoduje escaping vCard (\\n, \\, , \\;)', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Test Escape',
      'NOTE:Linia1\\nLinia2\\, z przecinkiem\\; i srednikiem',
      'END:VCARD',
    ].join('\r\n')
    const [c] = parseVcards(vcf)
    expect(c.notes).toBe('Linia1\nLinia2, z przecinkiem; i srednikiem')
  })

  it('uzupełnia displayName z N gdy brak FN', () => {
    const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'N:Kowalski;Jan;;;', 'END:VCARD'].join('\r\n')
    const [c] = parseVcards(vcf)
    expect(c.displayName).toBe('Jan Kowalski')
  })

  it('pomija całkiem puste karty', () => {
    const vcf = ['BEGIN:VCARD', 'VERSION:3.0', 'END:VCARD'].join('\r\n')
    expect(parseVcards(vcf)).toHaveLength(0)
  })

  it('zwraca pustą listę dla pustego wejścia', () => {
    expect(parseVcards('')).toEqual([])
    expect(parseVcards('   ')).toEqual([])
  })

  it('ignoruje prefiks grupy property (item1.EMAIL)', () => {
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Grupa Test',
      'item1.EMAIL:grupa@test.pl',
      'END:VCARD',
    ].join('\r\n')
    const [c] = parseVcards(vcf)
    expect(c.emails).toEqual(['grupa@test.pl'])
  })
})

describe('generator vCard', () => {
  it('generuje poprawną kartę 3.0', () => {
    const out = generateVcard({
      displayName: 'Jan Kowalski',
      firstName: 'Jan',
      lastName: 'Kowalski',
      org: 'Danaco',
      title: 'Prawnik',
      emails: ['jan@danaco.pl'],
      phones: ['+48600100200'],
      tags: ['VIP'],
      notes: 'Uwaga',
    })
    expect(out).toContain('BEGIN:VCARD')
    expect(out).toContain('VERSION:3.0')
    expect(out).toContain('FN:Jan Kowalski')
    expect(out).toContain('N:Kowalski;Jan;;;')
    expect(out).toContain('ORG:Danaco')
    expect(out).toContain('EMAIL;TYPE=INTERNET:jan@danaco.pl')
    expect(out).toContain('TEL:+48600100200')
    expect(out).toContain('CATEGORIES:VIP')
    expect(out).toContain('END:VCARD')
    expect(out.endsWith('\r\n')).toBe(true)
  })

  it('escapuje znaki specjalne przy generowaniu', () => {
    const out = generateVcard({ displayName: 'A, B; C', notes: 'wiersz1\nwiersz2' })
    expect(out).toContain('FN:A\\, B\\; C')
    expect(out).toContain('NOTE:wiersz1\\nwiersz2')
  })

  it('round-trip: generuj -> parsuj zachowuje dane', () => {
    const src = {
      displayName: 'Maria Wiśniewska',
      firstName: 'Maria',
      lastName: 'Wiśniewska',
      org: 'Kancelaria',
      title: 'Radca',
      emails: ['maria@kanc.pl', 'm.w@example.com'],
      phones: ['+48 700 800 900'],
      tags: ['Klient', 'Priorytet'],
      notes: 'Linia 1\nLinia 2',
    }
    const vcf = generateVcard(src)
    const [c] = parseVcards(vcf)
    expect(c.displayName).toBe(src.displayName)
    expect(c.firstName).toBe('Maria')
    expect(c.lastName).toBe('Wiśniewska')
    expect(c.org).toBe('Kancelaria')
    expect(c.emails).toEqual(src.emails)
    expect(c.phones).toEqual(src.phones)
    expect(c.tags).toEqual(src.tags)
    expect(c.notes).toBe('Linia 1\nLinia 2')
  })

  it('generuje wiele kart z generateVcards', () => {
    const out = generateVcards([{ displayName: 'A' }, { displayName: 'B' }])
    expect(out.match(/BEGIN:VCARD/g)).toHaveLength(2)
    expect(out.match(/END:VCARD/g)).toHaveLength(2)
  })

  it('pomija puste tablice e-maili/telefonów/tagów', () => {
    const out = generateVcard({ displayName: 'Pusty', emails: [], phones: [], tags: [] })
    expect(out).not.toContain('EMAIL')
    expect(out).not.toContain('TEL')
    expect(out).not.toContain('CATEGORIES')
  })
})
