-- Up Migration
ALTER TABLE insurance_claim_details DROP CONSTRAINT insurance_claim_details_pkey;
ALTER TABLE insurance_claim_details ALTER COLUMN company_tpa_id DROP NOT NULL;
ALTER TABLE insurance_claim_details ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid();
CREATE INDEX idx_icd_tpa_id ON insurance_claim_details(company_tpa_id);

-- Down Migration
DROP INDEX idx_icd_tpa_id;
ALTER TABLE insurance_claim_details DROP CONSTRAINT insurance_claim_details_pkey;
ALTER TABLE insurance_claim_details DROP COLUMN id;
ALTER TABLE insurance_claim_details ALTER COLUMN company_tpa_id SET NOT NULL;
ALTER TABLE insurance_claim_details ADD PRIMARY KEY (company_tpa_id);