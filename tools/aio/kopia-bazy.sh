#!/bin/bash
# Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved.
# Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl
# https://github.com/DanacoOfficial | support@danaco-group.pl
# Danaco AiO — dobowa kopia bazy danaco_aio (kontener danaco-aio-postgres-1, 127.0.0.1:5433).
# Rotacja tygodniowa bez kasowania: plik danaco_aio-<dzien tygodnia>.dump jest nadpisywany co 7 dni.
# Odtworzenie: docker exec -i danaco-aio-postgres-1 pg_restore -U aio -d danaco_aio --clean --if-exists < PLIK
set -euo pipefail
KAT="${KAT:-/srv/projects/danaco-aio/environments/production/data/kopie}"
DZIEN="$(LC_ALL=C date -u +%a)"
CEL="$KAT/danaco_aio-$DZIEN.dump"
TMP="$CEL.tworzenie"
docker exec danaco-aio-postgres-1 pg_dump -U aio -d danaco_aio -Fc > "$TMP"
# Kontrola: archiwum musi dac sie odczytac.
docker exec -i danaco-aio-postgres-1 pg_restore -l < "$TMP" > /dev/null
mv -f "$TMP" "$CEL"
echo "kopia danaco_aio: $CEL ($(stat -c %s "$CEL") B)"
