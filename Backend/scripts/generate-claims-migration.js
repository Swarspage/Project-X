const fs = require("fs");
const path = require("path");
const inv = require("../src/schema/field_inventory.json");

const sqlType = (t) =>
  t === "yes_no" || t === "checkbox" ? "boolean" : "text";
const cols = inv.fields.map((f) => `  ${f.key} ${sqlType(f.type)}`).join(",\n");

const sql = `-- Up Migration
CREATE TABLE claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES documents(id),
  status text NOT NULL DEFAULT 'uploaded'
    CHECK (status IN ('uploaded','processing','needs_review','approved','failed')),
  failure_reason text,
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
${cols}
);
CREATE INDEX idx_claims_status ON claims(status);
CREATE INDEX idx_claims_policy_no ON claims(policy_no);

-- Down Migration
DROP TABLE claims;
`;

const file = path.join(
  __dirname,
  "..",
  "migrations",
  `${Date.now()}_claims.sql`,
);
fs.writeFileSync(file, sql);
console.log("Wrote", file);
