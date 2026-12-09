-- Up Migration
CREATE SEQUENCE claim_id_seq START 1;

-- Existing test submissions get their own IDs too
ALTER TABLE claim_submissions
  ADD COLUMN claim_id text NOT NULL
  DEFAULT ('CLM-' || lpad(nextval('claim_id_seq')::text, 8, '0'));

ALTER TABLE claim_submissions
  ADD CONSTRAINT claim_submissions_claim_id_key UNIQUE (claim_id);

-- Final table: add, fill from the submission, then lock down
ALTER TABLE insurance_claim_details ADD COLUMN claim_id text;

UPDATE insurance_claim_details d
SET claim_id = s.claim_id
FROM claim_submissions s
WHERE s.id = d.submission_id;

ALTER TABLE insurance_claim_details ALTER COLUMN claim_id SET NOT NULL;

ALTER TABLE insurance_claim_details
  ADD CONSTRAINT insurance_claim_details_claim_id_key UNIQUE (claim_id);

-- Down Migration
ALTER TABLE insurance_claim_details DROP COLUMN claim_id;
ALTER TABLE claim_submissions DROP COLUMN claim_id;
DROP SEQUENCE claim_id_seq;