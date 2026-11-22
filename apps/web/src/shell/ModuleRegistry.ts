// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Rejestr modułów powłoki Danaco AiO.
 *
 * Łączy deklaratywny katalog modułów (CORE_MODULES z @danaco-aio/contracts)
 * z konkretnymi, leniwie ładowanymi komponentami tras (React.lazy). Powłoka
 * (Layout + App) używa tego rejestru do zbudowania nawigacji 5-strefowej oraz
 * tras routera.
 *
 * KONTRAKT MODUŁU POCZTY: moduł `mail` (właściciel: osobny agent) udostępnia
 * komponent React pod ścieżką `./modules/mail` jako eksport `MailModule`
 * (z fallbackiem na eksport domyślny). Montowany jest pod trasą `/mail/*`.
 * Pozostałe moduły rdzenia renderują na razie stronę-zaślepkę.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { CORE_MODULES, type ModuleDescriptor, type ShellZone } from '@danaco-aio/contracts'
import { ModulePlaceholder } from './ModulePlaceholder'

export interface ShellZoneMeta {
  id: ShellZone
  title: string
  icon: string
}

/** Kolejność i etykiety stref w railu (audyt UX: stała, przewidywalna kolejność). */
export const SHELL_ZONES: ShellZoneMeta[] = [
  { id: 'communication', title: 'Komunikacja', icon: '✉' },
  { id: 'work', title: 'Praca', icon: '⛭' },
  { id: 'entertainment', title: 'Rozrywka', icon: '◷' },
  { id: 'tools', title: 'Narzędzia', icon: '⚒' },
  { id: 'system', title: 'System', icon: '⚙' },
]

/** Mapa znacznik-ikony -> symbol prezentacyjny (bez zależności od biblioteki ikon). */
const ICON_GLYPH: Record<string, string> = {
  mail: '✉',
  chat: '💬',
  calendar: '📅',
  contacts: '👤',
  tasks: '✓',
  tools: '⚒',
  globe: '🌐',
  hub: '◈',
  plugin: '🧩',
}

export function iconGlyph(icon: string): string {
  return ICON_GLYPH[icon] ?? '•'
}

/**
 * Leniwe ładowanie modułów. Każdy moduł żyje pod ./modules/<id>/index.{ts,tsx}
 * (własność osobnych agentów) i może nie istnieć przy samodzielnym buildzie powłoki.
 * Używamy jednego `import.meta.glob` (Vite), który NIE wysadza buildu przy braku
 * pliku, a obecne moduły montuje automatycznie. Konwencja eksportu: nazwany
 * `<Id>Module` (np. MailModule, CalendarModule, AiModule) z fallbackiem na default.
 */
const moduleGlobs = import.meta.glob('../modules/*/index.{ts,tsx}')

function globKeyFor(id: string): string | undefined {
  return Object.keys(moduleGlobs).find((k) => k === `../modules/${id}/index.tsx` || k === `../modules/${id}/index.ts`)
}

/** Oczekiwana nazwa nazwanego eksportu komponentu: id 'ai' -> 'AiModule'. */
function exportNameFor(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1) + 'Module'
}

export function hasModule(id: string): boolean {
  return !!globKeyFor(id)
}

function lazyModule(id: string): LazyExoticComponent<ComponentType> {
  return lazy(async () => {
    const key = globKeyFor(id)
    if (!key) return { default: () => null }
    const mod = (await moduleGlobs[key]()) as Record<string, unknown>
    const named = mod[exportNameFor(id)] as ComponentType | undefined
    const Comp = named ?? (mod.default as ComponentType | undefined)
    return { default: Comp ?? (() => null) }
  })
}

export interface RegisteredModule {
  descriptor: ModuleDescriptor
  /** Komponent montowany pod trasą modułu (z obsługą zagnieżdżeń /id/*). */
  component: LazyExoticComponent<ComponentType> | ComponentType
  /** Czy moduł obsługuje własne trasy potomne (montaż jako /route/*). */
  nested: boolean
}

/**
 * Buduje rejestr modułów. Moduły z obecnym folderem ./modules/<id> dostają
 * prawdziwy komponent (trasy potomne); reszta — zaślepkę "Moduł w przygotowaniu".
 */
export function buildModuleRegistry(): RegisteredModule[] {
  return [...CORE_MODULES]
    .sort((a, b) => a.order - b.order)
    .map((descriptor) => {
      if (hasModule(descriptor.id)) {
        return { descriptor, component: lazyModule(descriptor.id), nested: true }
      }
      const Placeholder: ComponentType = () => ModulePlaceholder({ descriptor })
      return { descriptor, component: Placeholder, nested: false }
    })
}

/** Grupuje moduły według strefy (do nawigacji w sidebarze). */
export function modulesByZone(
  registry: RegisteredModule[],
  zone: ShellZone,
): RegisteredModule[] {
  return registry.filter((m) => m.descriptor.zone === zone)
}
