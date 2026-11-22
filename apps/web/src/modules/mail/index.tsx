// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu poczty montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie przez
 * import.meta.glob i oczekuje nazwanego eksportu `MailModule` (z fallbackiem na
 * eksport domyślny). Moduł montowany jest pod trasą `/mail/*`.
 *
 * MailApp zarządza całym stanem widoku poczty wewnętrznie (konto/folder/
 * wiadomość), więc nie wymaga tras potomnych routera.
 */
import { MailApp } from './MailApp'

export function MailModule() {
  return <MailApp />
}

export default MailModule
