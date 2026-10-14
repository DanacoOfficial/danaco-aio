-- P3.2: indeks GIN dla wyszukiwania pełnotekstowego (FTS) nad messages_unified.
-- Wyrażenie MUSI być identyczne jak w RagService.search, by planner użył indeksu.
CREATE INDEX IF NOT EXISTS "messages_unified_fts_idx"
  ON "messages_unified"
  USING GIN (to_tsvector('simple', coalesce(subject, '') || ' ' || coalesce("bodyText", '')));
