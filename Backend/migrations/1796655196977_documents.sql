-- Up Migration

CREATE TABLE documents (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_channel    text NOT NULL CHECK (source_channel IN ('scan','manual_form')),
  original_filename text NOT NULL,
  mime_type         text NOT NULL,
  size_bytes        bigint NOT NULL,
  bucket            text NOT NULL,
  object_key        text NOT NULL,
  checksum_sha256   text NOT NULL UNIQUE,
  uploaded_by       uuid,
  received_at       timestamptz NOT NULL DEFAULT now()
);

-- Down Migration

DROP TABLE documents;