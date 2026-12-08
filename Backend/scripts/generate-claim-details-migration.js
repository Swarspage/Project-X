const fs = require("fs");
const path = require("path");
const inv = require("../src/schema/field_inventory.json");

const PK = "company_tpa_id";
const sqlType = (t) =>
  t === "yes_no" || t === "checkbox" ? "boolean" : "text";

// 1. One column per form field
const formCols = inv.fields.map((f) => ({ key: f.key, type: sqlType(f.type) }));

// 2. Section F bills flattened: bill_1_bill_no ... bill_4_amount (sr_no skipped)
const bills = inv.tables.find((t) => t.name === "claim_bills");
const billCols = [];
for (let i = 1; i <= bills.max_rows_on_form; i++) {
  for (const c of bills.columns) {
    if (c.key === "sr_no") continue;
    billCols.push({ key: `bill_${i}_${c.key}`, type: "text" });
  }
}

const line = (c) => `  ${c.key} ${c.type}${c.key === PK ? " PRIMARY KEY" : ""}`;
const cols = [...formCols, ...billCols].map(line).join(",\n");

const sql = `-- Up Migration
DROP TABLE claims;

-- Workflow table: tracks each upload before it becomes a final row
CREATE TABLE claim_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id),
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded','processing','needs_review','approved','failed')),
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_claim_submissions_status ON claim_submissions(status);

-- Final table: one row per approved form
CREATE TABLE insurance_claim_details (
${cols},
  submission_id uuid NOT NULL UNIQUE REFERENCES claim_submissions(id),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_icd_policy_no ON insurance_claim_details(policy_no);

-- Down Migration
DROP TABLE insurance_claim_details;
DROP TABLE claim_submissions;
`;

const file = path.join(
  __dirname,
  "..",
  "migrations",
  `${Date.now()}_insurance_claim_details.sql`,
);
fs.writeFileSync(file, sql);
console.log("Wrote", file);
console.log("Form columns:", formCols.length + billCols.length);
