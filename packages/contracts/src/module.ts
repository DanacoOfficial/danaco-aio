// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Rejestr modułów powłoki (App Shell). Front używa tego do budowy nawigacji 5-strefowej
 * i leniwego ładowania modułów stref: KOMUNIKACJA / PRACA / ROZRYWKA / NARZĘDZIA.
 */

export type ShellZone = 'communication' | 'work' | 'entertainment' | 'tools' | 'system'

export interface ModuleDescriptor {
  id: string
  title: string
  zone: ShellZone
  icon: string
  /** Ścieżka routingu w powłoce. */
  route: string
  /** Uprawnienie wymagane, by moduł był widoczny (opcjonalne). */
  requiredPermission?: string
  /** Czy moduł wymaga powłoki desktop (np. sprzęt, przeglądarka-w-hubie). */
  desktopOnly?: boolean
  order: number
}

/** Katalog modułów rdzenia — rozszerzany przez wtyczki w czasie wykonania. */
export const CORE_MODULES: ModuleDescriptor[] = [
  { id: 'mail', title: 'Poczta', zone: 'communication', icon: 'mail', route: '/mail', order: 10, requiredPermission: 'mail.read' },
  { id: 'channels', title: 'Wiadomości', zone: 'communication', icon: 'chat', route: '/channels', order: 20 },
  { id: 'calendar', title: 'Kalendarz', zone: 'work', icon: 'calendar', route: '/calendar', order: 30 },
  { id: 'contacts', title: 'Kontakty', zone: 'work', icon: 'contacts', route: '/contacts', order: 40 },
  { id: 'tasks', title: 'Zadania', zone: 'work', icon: 'tasks', route: '/tasks', order: 50 },
  { id: 'tools', title: 'Narzędzia', zone: 'tools', icon: 'tools', route: '/tools', order: 60, desktopOnly: true },
  { id: 'browser', title: 'Przeglądarka', zone: 'tools', icon: 'globe', route: '/browser', order: 70, desktopOnly: true },
  { id: 'hub', title: 'Danaco HUB', zone: 'work', icon: 'hub', route: '/hub', order: 80 },
  { id: 'plugins', title: 'Rozszerzenia', zone: 'system', icon: 'plugin', route: '/plugins', order: 90 },
]
