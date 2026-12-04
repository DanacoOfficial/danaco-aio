// Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
// Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
// https://github.com/DanacoOfficial | support@danaco-group.pl
/**
 * Strona-zaślepka dla modułów rdzenia, które nie mają jeszcze implementacji
 * (Kalendarz, Kontakty, Zadania, Narzędzia, Przeglądarka, HUB, Rozszerzenia,
 * Wiadomości). Komunikat: "Moduł w przygotowaniu".
 */
import type { ModuleDescriptor } from '@danaco-aio/contracts'
import { iconGlyph } from './ModuleRegistry'

export function ModulePlaceholder({ descriptor }: { descriptor: ModuleDescriptor }) {
  return (
    <section className="placeholder" aria-labelledby="placeholder-title">
      <div className="placeholder__icon" aria-hidden="true">
        {iconGlyph(descriptor.icon)}
      </div>
      <h2 className="placeholder__title" id="placeholder-title">
        {descriptor.title}
      </h2>
      <p className="placeholder__text">
        Moduł w przygotowaniu. Już wkrótce będzie dostępny w tej strefie platformy.
      </p>
    </section>
  )
}
