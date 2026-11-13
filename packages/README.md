# danaco-aio/repository/packages — pakiety wspólne

## Cel
Katalog `packages/` monorepo `danaco-aio`: pakiety wspólne (`packages/<język>/<pakiet>`) używane przez aplikacje i usługi.

## Kto korzysta
Aplikacje i usługi repozytorium, budowa wydania.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (pakiet uzupełnienia luk: README katalogów funkcjonalnych) | tak |
| `contracts/` | produkt `contracts`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |
| `example-plugin/` | produkt `example-plugin`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |
| `plugin-sdk/` | produkt `plugin-sdk`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; zmiany przez commit w repozytorium projektu. Pozycję spoza wykazu dopisuje ten, kto ją zakłada.
