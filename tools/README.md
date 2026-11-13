# danaco-aio/repository/tools — narzędzia pracy z projektem

## Cel
Katalog `tools/` monorepo `danaco-aio`: narzędzia pracy z projektem (skrypty administracyjne, budowy, kopii, kontroli), nie są częścią wydania usług.

## Kto korzysta
Sesje Danaco Agent i administrator.

## Wykaz
| Plik/katalog | Rola | Kto tworzy | Trwały |
|---|---|---|---|
| `README.md` | ten opis | Danaco Agent (pakiet uzupełnienia luk: README katalogów funkcjonalnych) | tak |
| `aio/` | produkt `aio`: `dev-up.sh`, `kopia-bazy.sh`, `seed.mjs`, `staging-deploy.sh`, `verify.sh` | sesje rozwoju | tak |

## Sprzątanie
Zawartość zarządzana przez git; zmiany przez commit w repozytorium projektu. Pozycję spoza wykazu dopisuje ten, kto ją zakłada.
