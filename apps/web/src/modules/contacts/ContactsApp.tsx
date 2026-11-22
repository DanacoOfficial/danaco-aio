// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * ContactsApp — główny widok modułu Kontakty / CRM (układ 2-kolumnowy: lista /
 * karta). Zarządza stanem: wyszukiwanie, aktywny tag, wybrany kontakt, otwarty
 * formularz (nowy/edycja). Dane przez React Query (AbortController). Import/eksport
 * vCard (POST /api/contacts/import, GET /api/contacts/export).
 *
 * Spina komponenty modułu. Tylko pliki w apps/web/src/modules/contacts/.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import './contacts.css'
import { ContactList } from './ContactList'
import { ContactCard } from './ContactCard'
import { ContactForm } from './ContactForm'
import { contactsApi } from './contactsApi'
import { errorMessage } from '../../lib/api'
import { useContact, useContacts, useDeleteContact, useImportVcard } from './hooks'
import type { ContactDto } from './types'
import { Icon } from '../../lib/Icon'

/** Debounce wartości (do wyszukiwania — unika zapytania na każdą literę). */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function ContactsApp() {
  const [search, setSearch] = useState('')
  const [activeTag, setActiveTag] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [formState, setFormState] = useState<ContactDto | null | 'new'>(null)
  const [toast, setToast] = useState<string | null>(null)

  const debouncedSearch = useDebounced(search, 250)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Lista jest scopowana po tenancie na serwerze; tag filtrujemy serwerowo.
  const contactsQ = useContacts(debouncedSearch, activeTag)
  const list = contactsQ.data?.contacts ?? []
  const total = contactsQ.data?.total ?? 0

  const detailQ = useContact(activeId)
  const importVcard = useImportVcard()
  const deleteContact = useDeleteContact()

  // Zbiór wszystkich tagów (z bieżącej listy) — do paska filtra.
  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const c of list) for (const t of c.tags) set.add(t)
    if (activeTag) set.add(activeTag)
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pl'))
  }, [list, activeTag])

  // Jeśli wybrany kontakt zniknął z listy (filtr/usunięcie), wyczyść zaznaczenie.
  useEffect(() => {
    if (activeId && !contactsQ.isLoading && !list.some((c) => c.id === activeId)) {
      // pozostaw, jeśli mamy go w detailu (filtr mógł go ukryć) — ale usunięty znika
      if (!detailQ.data) setActiveId(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, contactsQ.isLoading])

  // Auto-ukrycie toasta.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  const toggleTag = (tag: string) => {
    setActiveTag((cur) => (cur === tag ? '' : tag))
  }

  const handleDelete = async () => {
    if (!activeId) return
    const c = detailQ.data
    const name = c?.displayName ?? 'ten kontakt'
    if (!window.confirm(`Usunąć kontakt „${name}”? Tej operacji nie można cofnąć.`)) return
    try {
      await deleteContact.mutateAsync(activeId)
      setActiveId(null)
      setToast('Kontakt usunięty.')
    } catch (e) {
      setToast(errorMessage(e))
    }
  }

  // ---------- import vCard ----------
  const onPickFile = () => fileInputRef.current?.click()

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // pozwól wybrać ten sam plik ponownie
    if (!file) return
    try {
      const text = await file.text()
      const res = await importVcard.mutateAsync(text)
      setToast(
        `Zaimportowano ${res.imported} ${res.imported === 1 ? 'kontakt' : 'kontaktów'}` +
          (res.skipped ? `, pominięto ${res.skipped}.` : '.'),
      )
    } catch (err) {
      setToast(errorMessage(err))
    }
  }

  // ---------- eksport vCard ----------
  const onExport = async () => {
    try {
      const vcard = await contactsApi.exportVcard({
        q: debouncedSearch || undefined,
        tag: activeTag || undefined,
      })
      const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'kontakty.vcf'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      setToast('Wyeksportowano kontakty (vCard).')
    } catch {
      setToast('Nie udało się wyeksportować kontaktów.')
    }
  }

  const importing = importVcard.isPending

  return (
    <>
      <div className={'ct-root' + (activeId ? ' ct-root--reading' : '')}>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <ContactList
            contacts={list}
            total={total}
            loading={contactsQ.isLoading}
            error={contactsQ.isError}
            search={search}
            onSearchChange={setSearch}
            tags={allTags}
            activeTag={activeTag}
            onToggleTag={toggleTag}
            activeId={activeId}
            onOpen={setActiveId}
            onNew={() => setFormState('new')}
          />
          <div
            style={{
              display: 'flex',
              gap: 8,
              padding: '10px 12px',
              borderTop: '1px solid var(--border)',
              borderRight: '1px solid var(--border)',
            }}
          >
            <button
              type="button"
              className="btn btn--ghost"
              onClick={onPickFile}
              disabled={importing}
            >
              {importing ? 'Importowanie…' : '⬆ Import vCard'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={onExport}>
              <Icon name="download" size={15} /> Eksport vCard
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".vcf,text/vcard,text/x-vcard"
              onChange={onFileChange}
              style={{ display: 'none' }}
              aria-hidden="true"
              tabIndex={-1}
            />
          </div>
        </div>

        <ContactCard
          contact={activeId ? (detailQ.data ?? null) : null}
          loading={!!activeId && detailQ.isLoading}
          error={!!activeId && detailQ.isError}
          onEdit={() => detailQ.data && setFormState(detailQ.data)}
          onDelete={handleDelete}
          onBack={() => setActiveId(null)}
        />
      </div>

      {formState && (
        <ContactForm
          contact={formState === 'new' ? null : formState}
          onClose={() => setFormState(null)}
          onSaved={(saved) => {
            setFormState(null)
            setActiveId(saved.id)
            setToast(formState === 'new' ? 'Kontakt utworzony.' : 'Zmiany zapisane.')
          }}
        />
      )}

      {toast && (
        <div className="ct-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  )
}
