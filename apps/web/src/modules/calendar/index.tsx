// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu kalendarza montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i
 * oczekuje nazwanego eksportu `CalendarModule` (z fallbackiem na eksport
 * domyślny). Moduł montowany jest pod trasą `/calendar`.
 *
 * CalendarApp zarządza całym stanem widoku wewnętrznie (widok/zakres/modal),
 * więc nie wymaga tras potomnych routera.
 */
import { CalendarApp } from './CalendarApp'

export function CalendarModule() {
  return <CalendarApp />
}

export default CalendarModule
