const db = require("../config/db");
const AppError = require("../utils/AppError");
const isUuid = require("../utils/isUuid");
const { getOrderedFields } = require("../schema/fields");

const FIELDS = getOrderedFields(); // 105 fields, form order
const BOOLEAN_TYPES = new Set(["yes_no", "checkbox"]);

// Staging text -> final column value
//   blank          -> NULL
//   yes / checked  -> true, no / unchecked -> false (boolean columns only)
//   everything else stays text
function toDbValue(meta, value) {
  if (value === null || value === undefined) return null;
  const v = String(value).trim();
  if (v === "") return null;

  if (BOOLEAN_TYPES.has(meta.type)) {
    const lower = v.toLowerCase();
    if (lower === "yes" || lower === "checked") return true;
    if (lower === "no" || lower === "unchecked") return false;
    throw new AppError(
      409,
      `${meta.key}: cannot read "${v}" as yes or no. Correct it in review.`,
    );
  }
  return v;
}

async function approve(submissionId) {
  if (!isUuid(submissionId)) throw new AppError(400, "Invalid submission id");

  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");

    // Lock the submission so a correction or a second approve cannot run at the same time
    const sub = await client.query(
      "SELECT status, claim_id FROM claim_submissions WHERE id = $1 FOR UPDATE",
      [submissionId],
    );
    if (!sub.rows.length) throw new AppError(404, "Submission not found");
    const { status, claim_id: claimId } = sub.rows[0];
    if (status !== "needs_review") {
      throw new AppError(409, `Submission is ${status}, not needs_review`);
    }

    // Every highlighted field must have been confirmed or corrected
    const pending = await client.query(
      `SELECT count(*)::int AS n FROM field_extractions
        WHERE submission_id = $1 AND confidence_flag = 'unclear' AND reviewed_at IS NULL`,
      [submissionId],
    );
    if (pending.rows[0].n > 0) {
      throw new AppError(
        409,
        `${pending.rows[0].n} highlighted fields still need review`,
        {
          unreviewed_flagged: pending.rows[0].n,
        },
      );
    }

    const rows = await client.query(
      "SELECT field_key, raw_value, corrected_value FROM field_extractions WHERE submission_id = $1",
      [submissionId],
    );
    if (!rows.rows.length)
      throw new AppError(409, "No extracted fields to approve");

    // The final value is the reviewer's correction if there is one, otherwise the AI value
    const effective = new Map(
      rows.rows.map((r) => [r.field_key, r.corrected_value ?? r.raw_value]),
    );

    // Column names come from the field inventory (fixed), never from user input
    const columns = [
      "claim_id",
      "submission_id",
      "approved_at",
      ...FIELDS.map((f) => f.key),
    ];
    const placeholders = [
      "$1",
      "$2",
      "now()",
      ...FIELDS.map((_, i) => `$${i + 3}`),
    ];
    const params = [
      claimId,
      submissionId,
      ...FIELDS.map((f) => toDbValue(f, effective.get(f.key))),
    ];

    const inserted = await client.query(
      `INSERT INTO insurance_claim_details (${columns.map((c) => `"${c}"`).join(", ")})
       VALUES (${placeholders.join(", ")})
       RETURNING id`,
      params,
    );

    await client.query(
      "UPDATE claim_submissions SET status = 'approved', updated_at = now() WHERE id = $1",
      [submissionId],
    );
    await client.query(
      "INSERT INTO claim_audit_log (submission_id, action) VALUES ($1, 'approved')",
      [submissionId],
    );

    await client.query("COMMIT");
    return {
      submission_id: submissionId,
      claim_id: claimId,
      record_id: inserted.rows[0].id,
      status: "approved",
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "23505")
      throw new AppError(409, "This submission already has a record");
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { approve };
