[← Danaco AiO](../README.pl.md) · [English](security.md)

# Bezpieczeństwo

Tabela opisuje wersję rozwojową.

| Obszar | Jak działa |
|---|---|
| **Logowanie** | Klucz dostępu, hasło albo PIN. |
| **Hasła i PIN-y** | Zapisane jako skróty scrypt, nigdy jako tekst. |
| **Dane dostępowe skrzynek i kanałów** | Szyfrowane algorytmem AES-256-GCM i przypisane do jednej organizacji. |
| **Organizacje** | Każdy zapis należy do jednej organizacji. |
| **Uprawnienia** | Osobne uprawnienia do poczty, kanałów, rozszerzeń i zarządzania. |
| **Próby logowania** | Ograniczone, z ostrzejszym limitem dla haseł i PIN-ów. |
| **Obrazy z sieci w poczcie** | Zablokowane do czasu zgody. |
| **Rozszerzenia zewnętrzne** | Zablokowane, dopóki nie będą działać w izolacji. |

Podatność zgłoś zgodnie z [polityką bezpieczeństwa](../SECURITY.md).
