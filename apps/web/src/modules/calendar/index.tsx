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
