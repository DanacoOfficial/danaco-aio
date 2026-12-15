# Danaco AiO: Przegląd architektury

Schemat pokazuje główne części produktu i kierunek żądań. Pomija hosty, adresy i szczegóły realizacji. Opis części zawiera [wersja angielska](architecture.md).

```mermaid
flowchart LR
    U([Użytkownik])
    C0["Powłoki"]
    C1["API"]
    C2["Zadania"]
    C3["Wtyczki"]
    C4["Dane"]
    U --> C0
    C0 --> C1
    C0 --> C2
    C0 --> C3
    C0 --> C4
```

Części produktu:

- Powłoki
- API
- Zadania
- Wtyczki
- Dane
