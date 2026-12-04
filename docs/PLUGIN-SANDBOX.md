<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# Sandbox wtyczek — projekt izolacji third-party (audyt R5)

## Stan obecny (P3.4, wdrożone)
- Wtyczki wykonują się **in-process**; host (`buildHostApi`) gatuje capability (storage.kv,
  http.outbound z allowlistą hostów, events.subscribe) — ale kod wtyczki ma teoretycznie dostęp
  do `require`/`fs`/`net`, bo działa w procesie hosta.
- **Brama trust (egzekwowana)**: `isInProcessExecutionAllowed` + `assertTrusted` w
  `PluginsService.install/enable` blokują WSZYSTKO poza `trust: 'first-party'`
  (`error: untrusted_plugin_blocked`). Rejestr zawiera wyłącznie wtyczki first-party.
  => third-party NIE może być zainstalowana ani uruchomiona do czasu sandboxa.

## Docelowa izolacja (odblokowuje marketplace third-party)
1. **worker_threads**: każda wtyczka ładowana w osobnym Workerze z `resourceLimits`
   (maxOldGenerationSizeMb, stackSizeMb) i bez przekazanego `process.env`.
2. **Capability broker przez MessagePort**: Worker NIE dostaje host API bezpośrednio.
   Wtyczka woła `postMessage({cap, method, args})`; główny wątek waliduje capability
   (jak dziś `requireGranted`) i wykonuje TYLKO dozwolone operacje (kv scoped po tenant+plugin,
   http z allowlistą), odsyłając wynik. Brak bezpośredniego `fs`/`net`/`require` w Workerze.
3. **Ograniczenie modułów w Workerze**: loader blokujący `node:fs`/`node:net`/`child_process`
   (np. `--experimental-policy` lub własny `module._load` hook / import-map), tylko whitelisted API.
4. **Limity czasu**: timeout per wywołanie hooka (terminate Workera po przekroczeniu).
5. **Weryfikacja podpisu manifestu** (ed25519, `node:crypto`): manifest podpisany kluczem
   wydawcy; host weryfikuje podpis kluczem publicznym (env/registry) PRZED ładowaniem.
   Dopiero podpisana + zweryfikowana wtyczka third-party może wejść do rejestru.
6. **Rejestr per-tenant** zamiast hardcoded first-party: instalacja third-party z weryfikacją
   podpisu i jawną zgodą tenanta na capability (UI grant/revoke).

## Test bezpieczeństwa (do dodania przy worker-sandboxie)
- wtyczka próbująca `require('fs')` / `fetch` poza brokerem → odmowa/crash izolowany,
- przekroczenie limitu pamięci/czasu → terminate bez wpływu na host,
- brak wycieku między wtyczkami/tenantami przez broker.
