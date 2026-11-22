// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu Kontakty / CRM montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i
 * oczekuje nazwanego eksportu `ContactsModule` (z fallbackiem na eksport
 * domyślny). Moduł montowany jest pod trasą `/contacts`.
 *
 * ContactsApp zarządza całym stanem widoku wewnętrznie (wyszukiwanie, wybrany
 * kontakt, formularz), więc nie wymaga tras potomnych routera.
 */
import { ContactsApp } from './ContactsApp'

export function ContactsModule() {
  return <ContactsApp />
}

export default ContactsModule
