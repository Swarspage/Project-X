-- Up Migration
CREATE TABLE field_extractions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id    uuid NOT NULL REFERENCES claim_submissions(id) ON DELETE CASCADE,
  run_id           uuid REFERENCES extraction_runs(id),
  field_key        text NOT NULL,
  raw_value        text,
  corrected_value  text,
  confidence_flag  text CHECK (confidence_flag IN ('clear','unclear','empty')),
  confidence_score numeric,
  reviewed_by      uuid,
  reviewed_at      timestamptz,
  UNIQUE (submission_id, field_key)
);
CREATE INDEX idx_field_extractions_flag ON field_extractions(confidence_flag);

-- Down Migration
DROP TABLE field_extractions;