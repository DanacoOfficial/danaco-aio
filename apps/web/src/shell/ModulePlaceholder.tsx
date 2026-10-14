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
