<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# danaco-aio/repository/apps — aplikacje projektu

## Cel
Katalog `apps/` monorepo `danaco-aio`: aplikacje projektu (`apps/<produkt>/<aplikacja>`).

## Kto korzysta
Budowa wydania (`deploy/steps/build`), sesje rozwoju.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (G3) | tak |
| `api/` | Danaco AiO — backend (NestJS, modularny monolit, multi-tenant) (package.json) | sesje rozwoju | tak |
| `desktop/` | powłoka desktop (Electron); opis `README.md` | sesje rozwoju | tak |
| `web/` | produkt `web`: `DESIGN-SYSTEM.md`, `index.html`, `package.json`, `public/`, `src/`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; zmiany przez commit w repozytorium projektu. Pozycję spoza wykazu dopisuje ten, kto ją zakłada.
