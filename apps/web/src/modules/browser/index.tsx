// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu Przeglądarka montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i oczekuje
 * nazwanego eksportu `BrowserModule` (z fallbackiem na eksport domyślny). Moduł
 * montowany jest pod trasą `/browser`.
 *
 * Wersja web to namiastka (pełna przeglądarka w hubie — w aplikacji desktop).
 */
import { BrowserApp } from './BrowserApp'

export function BrowserModule() {
  return <BrowserApp />
}

export default BrowserModule
