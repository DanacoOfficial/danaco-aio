// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Punkt wejścia modułu AI montowany w powłoce Danaco AiO.
 *
 * Rejestr powłoki (src/shell/ModuleRegistry.ts) ładuje ten plik leniwie i oczekuje
 * nazwanego eksportu `AiModule` (z fallbackiem na eksport domyślny). Moduł montowany
 * jest pod trasą `/ai`.
 *
 * Dodatkowo eksportujemy `InteractiveTranslator` — komponent tłumacza interaktywnego,
 * który powłoka może zamontować GLOBALNIE (poza trasą /ai), by tłumaczenie zaznaczeń
 * działało w całej aplikacji. AiApp montuje własną instancję dla samej trasy /ai.
 */
import { AiApp } from './AiApp'

export function AiModule() {
  return <AiApp />
}

export { InteractiveTranslator } from './InteractiveTranslator'
export { useAiStatus } from './hooks'

export default AiModule
