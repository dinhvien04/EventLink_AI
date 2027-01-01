-- Optional. Apply only to a dedicated development database after operator review.
BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS public.eventlink_rag_chunks (
  id text PRIMARY KEY,
  digest text NOT NULL CHECK (length(digest) = 64),
  indexed_text tsvector NOT NULL,
  trust real NOT NULL CHECK (trust BETWEEN 0 AND 1),
  embedding vector(1024)
);
REVOKE ALL ON public.eventlink_rag_chunks FROM PUBLIC;
-- Operator grants SELECT only to the runtime. No raw text, user rows or drafts here.
COMMIT;
