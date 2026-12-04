<!-- Copyright (c) 2026 Danaco Official | Danaco Holding Group Sp. z o.o. All rights reserved. -->
<!-- Use is subject to license terms: see the LICENSE file or https://www.danaco-group.pl -->
<!-- https://github.com/DanacoOfficial | support@danaco-group.pl -->
# RAG — ścieżka do wyszukiwania SEMANTYCZNEGO (pgvector + embeddingi)

## Stan obecny (P3.2)
`RagService` używa **PostgreSQL Full-Text Search** (`tsvector`/`tsquery`, ranking `ts_rank`,
konfiguracja `simple`) zamiast dawnego ILIKE. To realny ranking trafności — ale to wyszukiwanie
LEKSYKALNE (dopasowanie słów), nie semantyczne (znaczenia).

## Czego brakuje do pełnej semantyki (zweryfikowane jako niedostępne w tym środowisku)
1. **pgvector** — `SELECT name FROM pg_available_extensions WHERE name='vector'` → BRAK.
   Obraz Postgresa to `postgres:16-alpine` (bez pgvector).
2. **Dostawca embeddingów** — brak klucza (Anthropic NIE udostępnia embeddingów).
3. **Słownik 'polish'** dla FTS — `pg_ts_config` nie zawiera `polish` (stąd `simple`).

## Plan wdrożenia pełnej semantyki
1. **Postgres z pgvector**: zmienić obraz na `pgvector/pgvector:pg16` w `infra/docker-compose.yml`,
   `CREATE EXTENSION vector;` (migracja). Dodać kolumnę `embedding vector(N)` do `messages_unified`
   (N = wymiar modelu, np. 1536/1024).
2. **Dostawca embeddingów**: np. Voyage AI (`voyage-3`) lub OpenAI (`text-embedding-3-small`).
   Klucz w env (`EMBEDDINGS_API_KEY`), klient w `apps/api/src/modules/ai/embeddings.service.ts`.
3. **Pipeline indeksujący**: przy ingescie/wysyłce liczyć embedding treści i zapisywać do kolumny
   (batch dla istniejących). Indeks `ivfflat`/`hnsw` na kolumnie vector.
4. **Wyszukiwanie**: `ORDER BY embedding <=> $queryEmbedding` (cosine), z fallbackiem do FTS.
   Hybryda FTS+wektor (RRF) daje najlepsze wyniki.
5. **Słownik PL (opcjonalnie, dla FTS)**: rozszerzenie `dict_pl` / `hunspell` + konfiguracja
   `polish` → lepszy stemming bez embeddingów.

Izolacja multi-tenant: każde zapytanie (FTS i wektorowe) ZAWSZE filtrowane po `tenantId`.
