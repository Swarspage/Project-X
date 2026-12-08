-- Up Migration
CREATE TABLE extraction_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid NOT NULL REFERENCES claim_submissions(id) ON DELETE CASCADE,
  provider      text NOT NULL,
  model         text NOT NULL,
  section       text NOT NULL,
  raw_response  jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_extraction_runs_submission ON extraction_runs(submission_id);

-- Down Migration
DROP TABLE extraction_runs;