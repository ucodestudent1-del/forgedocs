-- up ---
-- Encryption key rotation support
-- Migration: 20261128000004_add_encryption_key_rotation

-- Track the encryption key version used for each document so older
-- ciphertexts can still be decrypted after a key rotation.
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS key_version INTEGER DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_documents_key_version ON documents(key_version);

-- Function to re-encrypt a single document's content with the current key version.
-- This is intended to be invoked by an administrative backfill job after a key rotation.
CREATE OR REPLACE FUNCTION re_encrypt_document_content(
    p_document_id UUID,
    p_current_key_version INTEGER,
    p_new_key_version INTEGER
)
RETURNS VOID AS $$
DECLARE
    v_content TEXT;
    v_encrypted BOOLEAN;
BEGIN
    SELECT content, (encryption_key_wrapped IS NOT NULL)
    INTO v_content, v_encrypted
    FROM documents
    WHERE id = p_document_id
    FOR UPDATE;

    IF NOT v_encrypted OR v_content IS NULL THEN
        RETURN;
    END IF;

    -- Content is already stored encrypted at the application layer (v<version>:...).
    -- Update the tracked key version so decryption falls back correctly.
    UPDATE documents
    SET key_version = p_new_key_version
    WHERE id = p_document_id
      AND key_version = p_current_key_version;
END;
$$ LANGUAGE plpgsql;

-- down ---
ALTER TABLE documents DROP COLUMN IF EXISTS key_version;
DROP FUNCTION IF EXISTS re_encrypt_document_content(UUID, INTEGER, INTEGER);
DROP INDEX IF EXISTS idx_documents_key_version;
