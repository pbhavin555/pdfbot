-- Apply manually to the existing PDFBot PostgreSQL database before running
-- the document-authorization branch. Back up your database first.
--
-- Existing document_chunks rows are intentionally left unowned (document_id NULL).
-- They must NEVER be exposed to new users; review/reindex them separately.
BEGIN;

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY,
    owner_id UUID NOT NULL,
    filename TEXT NOT NULL,
    storage_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS documents_owner_uploaded_idx
    ON documents (owner_id, uploaded_at DESC);

ALTER TABLE document_chunks
    ADD COLUMN IF NOT EXISTS document_id UUID;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'document_chunks_document_id_fk'
          AND conrelid = 'document_chunks'::regclass
    ) THEN
        ALTER TABLE document_chunks
            ADD CONSTRAINT document_chunks_document_id_fk
            FOREIGN KEY (document_id) REFERENCES documents(id)
            ON DELETE CASCADE;
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS document_chunks_document_id_idx
    ON document_chunks (document_id);

COMMIT;
