// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu Wtyczki / Rozszerzenia montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i oczekuje
 * nazwanego eksportu `PluginsModule` (z fallbackiem na eksport domyślny). Moduł
 * montowany jest pod trasą `/plugins`.
 *
 * PluginsApp zarządza całym stanem widoku wewnętrznie (lista, podgląd powierzchni,
 * operacje), więc nie wymaga tras potomnych routera.
 */
import { PluginsApp } from './PluginsApp'

export function PluginsModule() {
  return <PluginsApp />
}

export default PluginsModule
