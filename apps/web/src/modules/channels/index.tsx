// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu Skrzynka zunifikowana (kanały) montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i oczekuje
 * nazwanego eksportu `ChannelsModule` (z fallbackiem na eksport domyślny). Moduł
 * montowany jest pod trasą `/channels`.
 *
 * ChannelsApp zarządza całym stanem widoku wewnętrznie (filtr kanału, wybrana
 * konwersacja, modal kont), więc nie wymaga tras potomnych routera.
 */
import { ChannelsApp } from './ChannelsApp'

export function ChannelsModule() {
  return <ChannelsApp />
}

export default ChannelsModule
