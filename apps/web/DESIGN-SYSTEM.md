<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Danaco AiO — design system (stan + plan)

## Tokeny (jedno źródło: `src/styles.css :root`)
- **Kolor**: marka `--brand-green/-deep/-gold(+strong)`; powierzchnie `--bg/--surface/--surface-2`;
  tekst `--fg/--fg-muted`; stany `--accent/--danger/--border/--focus-ring`. Dark mode = te same
  tokeny przełączane w `@media (prefers-color-scheme: dark)`.
- **Typografia**: skala 1.250 `--text-xs..3xl`, `--leading-*`, `--tracking-*`, `--weight-*`. Font: Inter (UI) + Fraunces (display).
- **Spacing**: rytm 4px `--space-1..16`.
- **Promień**: `--radius-sm/md/lg/pill` (+ alias `--radius`).
- **Elewacja**: `--shadow-1/2/3` (+ alias `--shadow`).
- **Ruch**: `--ease-standard/-out`, `--dur-fast/base/slow`, `--transition` — wszystko za `prefers-reduced-motion`.

## Komponenty wspólne
- `lib/Icon.tsx` — ikony SVG (stroke, currentColor, ~34 nazw, prop `filled`). Zero emoji w UI.
- `.btn`/`.btn--primary/ghost/gold` — przyciski (styles.css).
- `.skeleton` (+`--text`) — placeholder ładowania z shimmerem (za prefers-reduced-motion).
  Użyty w listach: mail, tasks, contacts, channels, powiadomienia.
- `shell/ErrorBoundary.tsx` — fallback awarii modułu (zamiast białego ekranu).
- `shell/NotificationBell.tsx` — dzwonek realtime (SSE) z licznikiem/dropdownem.

## Migracja modułów na tokeny — stan
- Ekrany flagowe (auth/admin) — w pełni na kanonie + dark mode.
- Moduły: promienie (`--radius*`) i `--radius-pill` (999px) ztokenizowane; `gap` grid-zgodne
  (4/8/12/16px) → `--space-*` (wartościowo-identycznie).
- **POZOSTAJE (świadomie, wymaga QA wizualnego — nie automatyzować na ślepo):**
  - `gap`/`padding`/`margin` OFF-GRID (6/10/14px…) — decyzja: snapować do siatki 4px (zmienia
    wygląd) czy zostawić. Wymaga przeglądu projektanta.
  - `font-size` literalne (px) → `--text-*` (mapowanie px→rem niedokładne 1:1 — przegląd per moduł).
  - `box-shadow` literalne → `--shadow-*` gdzie pasują.

## Storybook + regresja wizualna — PLAN (świadomie odłożone)
Pełny Storybook to istotny narzut (deps + `.storybook` + osobny build) i ryzyko dla bramki CI —
dlatego NIE dorzucam go połowicznie. Plan wdrożenia, gdy będzie priorytet:
1. `pnpm dlx storybook@latest init --type react` w `apps/web` (builder: Vite — zgodny ze stackiem).
2. Stories dla: `Icon` (wszystkie nazwy + rozmiary), `.btn` (warianty/stany), `.skeleton`,
   `ErrorBoundary`, `NotificationBell`, paleta tokenów (kolor/typografia/spacing/elewacja).
3. Tryb jasny/ciemny w toolbarze (dekorator przełączający `prefers-color-scheme`/klasę).
4. Regresja wizualna: Storybook test-runner + Playwright snapshot, lub Chromatic.
   Bramka: snapshot diff blokuje merge przy nieoczekiwanej zmianie wizualnej.
5. CI: osobny krok `build-storybook` + test-runner (nie blokuje głównego `verify.sh` dopóki stabilny).
Do tego czasu instytucjonalizacją kanonu jest TEN dokument + tokeny w `:root` (jedno źródło).
