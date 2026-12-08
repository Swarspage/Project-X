-- Up Migration
CREATE TABLE claim_audit_log (
  id            bigserial PRIMARY KEY,
  submission_id uuid NOT NULL REFERENCES claim_submissions(id),
  actor_id      uuid,
  action        text NOT NULL,
  field_key     text,
  old_value     text,
  new_value     text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_submission ON claim_audit_log(submission_id);

-- Down Migration
DROP TABLE claim_audit_log;