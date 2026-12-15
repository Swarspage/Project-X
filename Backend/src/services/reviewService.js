const db = require("../config/db");
const AppError = require("../utils/AppError");
const isUuid = require("../utils/isUuid");
const { getOrderedFields } = require("../schema/fields");

const META = new Map(getOrderedFields().map((f) => [f.key, f]));
const MAX_ITEMS = 200;
const MAX_LEN = 500;

// Strict check for reviewer input. Only tick and choice fields are restricted.
// Dates, amounts and text are free, because validation rules are not defined yet.
function normalizeValue(meta, raw) {
  const value = raw.trim();
  if (value.length > MAX_LEN) {
    throw new AppError(
      400,
      `${meta.key}: value is too long (max ${MAX_LEN} characters)`,
    );
  }
  if (value === "") return value; // "" means the reviewer cleared the field

  const lower = value.toLowerCase();
  const bad = (hint) => {
    throw new AppError(400, `${meta.key}: ${hint}`);
  };
  const canon = (x) =>
    (meta.options || []).find(
      (o) => o.toLowerCase() === x.trim().toLowerCase(),
    );

  switch (meta.type) {
    case "yes_no":
      if (lower !== "yes" && lower !== "no") bad('use "yes" or "no"');
      return lower;
    case "checkbox":
      if (lower !== "checked" && lower !== "unchecked")
        bad('use "checked" or "unchecked"');
      return lower;
    case "choice": {
      const option = canon(value);
      if (!option) bad(`use one of: ${meta.options.join(", ")}`);
      return option;
    }
    case "multi_choice": {
      const parts = value.split(",").map(canon);
      if (parts.some((p) => !p))
        bad(`use values from: ${meta.options.join(", ")}`);
      return parts.join(", ");
    }
    default:
      return value;
  }
}

// body: { changes: [ { key, value? }, ... ] }
//   key and value  -> correct the field
//   key only       -> confirm the AI value as it is
// A correction of "" means the reviewer cleared the field.
async function updateFields(submissionId, body) {
  if (!isUuid(submissionId)) throw new AppError(400, "Invalid submission id");

  const items = body?.changes;
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(400, '"changes" must be a non-empty array');
  }
  if (items.length > MAX_ITEMS) {
    throw new AppError(400, `At most ${MAX_ITEMS} changes per request`);
  }

  // Validate everything before touching the database. If a key repeats, the last one wins.
  const wanted = new Map();
  for (const item of items) {
    if (!item || typeof item.key !== "string" || !META.has(item.key)) {
      throw new AppError(400, `Unknown field: ${item && item.key}`);
    }
    if (item.value !== undefined && typeof item.value !== "string") {
      throw new AppError(400, `${item.key}: value must be a string`);
    }
    const value =
      item.value === undefined
        ? undefined
        : normalizeValue(META.get(item.key), item.value);
    wanted.set(item.key, value);
  }

  const client = await db.pool.connect();
  try {
    await client.query("BEGIN");

    // Lock the submission so approve cannot run at the same moment
    const sub = await client.query(
      "SELECT status FROM claim_submissions WHERE id = $1 FOR UPDATE",
      [submissionId],
    );
    if (!sub.rows.length) throw new AppError(404, "Submission not found");
    if (sub.rows[0].status !== "needs_review") {
      throw new AppError(
        409,
        `Submission is ${sub.rows[0].status}, not needs_review`,
      );
    }

    const current = await client.query(
      `SELECT field_key, raw_value, corrected_value
         FROM field_extractions
        WHERE submission_id = $1 AND field_key = ANY($2::text[])
        FOR UPDATE`,
      [submissionId, [...wanted.keys()]],
    );
    const byKey = new Map(current.rows.map((r) => [r.field_key, r]));

    let edited = 0;
    let confirmed = 0;
    for (const [key, newValue] of wanted) {
      const row = byKey.get(key);
      if (!row)
        throw new AppError(400, `Field has no extracted value yet: ${key}`);

      const oldValue = row.corrected_value ?? row.raw_value ?? "";

      if (newValue !== undefined && newValue !== oldValue) {
        await client.query(
          `UPDATE field_extractions
              SET corrected_value = $3, reviewed_at = now()
            WHERE submission_id = $1 AND field_key = $2`,
          [submissionId, key, newValue],
        );
        await client.query(
          `INSERT INTO claim_audit_log (submission_id, action, field_key, old_value, new_value)
           VALUES ($1, 'field_corrected', $2, $3, $4)`,
          [submissionId, key, oldValue, newValue],
        );
        edited++;
      } else {
        await client.query(
          `UPDATE field_extractions SET reviewed_at = now()
            WHERE submission_id = $1 AND field_key = $2`,
          [submissionId, key],
        );
        confirmed++;
      }
    }

    await client.query(
      "UPDATE claim_submissions SET updated_at = now() WHERE id = $1",
      [submissionId],
    );

    const left = await client.query(
      `SELECT count(*)::int AS n FROM field_extractions
        WHERE submission_id = $1 AND confidence_flag = 'unclear' AND reviewed_at IS NULL`,
      [submissionId],
    );

    await client.query("COMMIT");
    return {
      submission_id: submissionId,
      edited,
      confirmed,
      unreviewed_flagged: left.rows[0].n,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { updateFields };
