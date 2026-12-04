<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# danaco-aio/repository/packages — pakiety wspólne

## Cel
Katalog `packages/` monorepo `danaco-aio`: pakiety wspólne (`packages/<język>/<pakiet>`) używane przez aplikacje i usługi.

## Kto korzysta
Aplikacje i usługi repozytorium, budowa wydania.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (G3) | tak |
| `contracts/` | produkt `contracts`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |
| `example-plugin/` | produkt `example-plugin`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |
| `plugin-sdk/` | produkt `plugin-sdk`: `package.json`, `src/`, `tsconfig.json` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; zmiany przez commit w repozytorium projektu. Pozycję spoza wykazu dopisuje ten, kto ją zakłada.
