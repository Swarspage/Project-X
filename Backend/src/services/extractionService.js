const db = require("../config/db");
const storage = require("./storageService");
const AppError = require("../utils/AppError");
const { extractAll } = require("./geminiExtractor");
const { getFieldsBySection } = require("../schema/fields");

/*
Full Flow

submission ID
  → mark submission processing
  → find the uploaded document
  → read its file from disk
  → Gemini extracts sections
  → save run history and field answers
  → mark submission needs_review
  → return counts and IDs
*/

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tick fields were wrong with a "clear" flag in testing, so a reviewer must always check them.
// Remove a type from this set only after tests on several forms show it is reliable.
const VERIFY_TYPES = new Set(["yes_no", "checkbox", "choice", "multi_choice"]);

// field key -> field type, for all sections
const TYPE_BY_KEY = {};
for (const fields of Object.values(getFieldsBySection())) {
  for (const f of fields) TYPE_BY_KEY[f.key] = f.type;
}

function finalFlag(key, flag) {
  return flag === "clear" && VERIFY_TYPES.has(TYPE_BY_KEY[key])
    ? "unclear"
    : flag;
}

// Saves one section: a run row, then all its fields with one upsert query
async function saveSection(client, submissionId, result) {
  const run = await client.query(
    `INSERT INTO extraction_runs (submission_id, provider, model, section, raw_response)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      submissionId,
      result.provider,
      result.model,
      result.section,
      JSON.stringify(result.raw),
    ],
  );

  const keys = [];
  const values = [];
  const flags = [];
  for (const [key, { value, flag }] of Object.entries(result.fields)) {
    keys.push(key);
    values.push(value === "" ? null : value);
    flags.push(finalFlag(key, flag));
  }

  await client.query(
    `INSERT INTO field_extractions (submission_id, run_id, field_key, raw_value, confidence_flag)
     SELECT $1::uuid, $2::uuid, t.k, t.v, t.f
     FROM unnest($3::text[], $4::text[], $5::text[]) AS t(k, v, f)
     ON CONFLICT (submission_id, field_key) DO UPDATE SET
       run_id = EXCLUDED.run_id,
       raw_value = EXCLUDED.raw_value,
       confidence_flag = EXCLUDED.confidence_flag,
       corrected_value = NULL,
       reviewed_by = NULL,
       reviewed_at = NULL`,
    [submissionId, run.rows[0].id, keys, values, flags],
  );

  return flags;
}

async function runExtraction(submissionId) {
  if (!UUID_RE.test(submissionId)) {
    throw new AppError(400, "Invalid submission id");
  }

  // Claim the job. Only one request can move a submission to 'processing'.
  const claimed = await db.query(
    `UPDATE claim_submissions
        SET status = 'processing', failure_reason = NULL, updated_at = now()
      WHERE id = $1 AND status IN ('uploaded', 'failed')
      RETURNING document_id, claim_id`,
    [submissionId],
  );
  if (!claimed.rows.length) {
    const found = await db.query(
      "SELECT status FROM claim_submissions WHERE id = $1",
      [submissionId],
    );
    if (!found.rows.length) throw new AppError(404, "Submission not found");
    throw new AppError(409, `Submission is already ${found.rows[0].status}`);
  }
  const { document_id: documentId, claim_id: claimId } = claimed.rows[0];

  try {
    const doc = await db.query(
      "SELECT object_key, mime_type FROM documents WHERE id = $1",
      [documentId],
    );
    const { object_key: key, mime_type: mimeType } = doc.rows[0];

    // Slow part (about 20-45 seconds). No DB connection is held while waiting.
    const buffer = await storage.read(key);
    const results = await extractAll({ buffer, mimeType });

    // Save everything or nothing
    const client = await db.pool.connect();
    const counts = { clear: 0, unclear: 0, empty: 0 };
    try {
      await client.query("BEGIN");
      for (const result of results) {
        const flags = await saveSection(client, submissionId, result);
        for (const flag of flags) counts[flag]++;
      }
      await client.query(
        "UPDATE claim_submissions SET status = 'needs_review', updated_at = now() WHERE id = $1",
        [submissionId],
      );
      await client.query(
        "INSERT INTO claim_audit_log (submission_id, action, new_value) VALUES ($1, 'extracted', $2)",
        [submissionId, results[0].model],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    return {
      submission_id: submissionId,
      claim_id: claimId,
      status: "needs_review",
      model: results[0].model,
      fields: counts.clear + counts.unclear + counts.empty,
      flags: counts,
    };
  } catch (err) {
    console.error("Extraction failed:", err.message);
    await db
      .query(
        "UPDATE claim_submissions SET status = 'failed', failure_reason = $2, updated_at = now() WHERE id = $1",
        [submissionId, String(err.message).slice(0, 500)],
      )
      .catch(() => {});
    throw new AppError(502, "Extraction failed", {
      reason: String(err.message).slice(0, 200),
    });
  }
}

module.exports = { runExtraction };
