const db = require("../config/db");
const storage = require("./storageService");
const AppError = require("../utils/AppError");
const isUuid = require("../utils/isUuid");
const { getOrderedFields } = require("../schema/fields");
const approvalService = require("../services/approvalService");

const STATUSES = [
  "uploaded",
  "processing",
  "needs_review",
  "approved",
  "failed",
];

function toInt(value, fallback, min, max) {
  const n = Number.parseInt(value, 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

async function listSubmissions({ status, page, limit }) {
  if (status && !STATUSES.includes(status)) {
    throw new AppError(400, `status must be one of: ${STATUSES.join(", ")}`);
  }
  const pageNo = toInt(page, 1, 1, 100000);
  const pageSize = toInt(limit, 20, 1, 100);
  const statusFilter = status || null;

  const [rows, total] = await Promise.all([
    db.query(
      `SELECT s.id, s.claim_id, s.status, s.created_at, s.updated_at,
              d.original_filename,
              (SELECT count(*)::int FROM field_extractions f
                WHERE f.submission_id = s.id AND f.confidence_flag = 'unclear') AS unclear_count,
              (SELECT f.raw_value FROM field_extractions f
                WHERE f.submission_id = s.id AND f.field_key = 'policy_no') AS policy_no
         FROM claim_submissions s
         JOIN documents d ON d.id = s.document_id
        WHERE ($1::text IS NULL OR s.status = $1)
        ORDER BY s.created_at DESC
        LIMIT $2 OFFSET $3`,
      [statusFilter, pageSize, (pageNo - 1) * pageSize],
    ),
    db.query(
      "SELECT count(*)::int AS n FROM claim_submissions WHERE ($1::text IS NULL OR status = $1)",
      [statusFilter],
    ),
  ]);
  return {
    items: rows.rows,
    page: pageNo,
    limit: pageSize,
    total: total.rows[0].n,
  };
}

async function getSubmission(id) {
  if (!isUuid(id)) throw new AppError(400, "Invalid submission id");

  const sub = await db.query(
    `SELECT s.id, s.claim_id, s.status, s.failure_reason, s.created_at, s.updated_at,
            d.id AS document_id, d.original_filename, d.mime_type, d.size_bytes
       FROM claim_submissions s
       JOIN documents d ON d.id = s.document_id
      WHERE s.id = $1`,
    [id],
  );
  if (!sub.rows.length) throw new AppError(404, "Submission not found");
  const s = sub.rows[0];

  const extracted = await db.query(
    `SELECT field_key, raw_value, corrected_value, confidence_flag, reviewed_at
       FROM field_extractions WHERE submission_id = $1`,
    [id],
  );
  const byKey = new Map(extracted.rows.map((r) => [r.field_key, r]));

  // Form order, with labels and options from the field inventory
  const fields = [];
  const summary = { clear: 0, unclear: 0, empty: 0 };
  for (const meta of getOrderedFields()) {
    const row = byKey.get(meta.key);
    if (!row) continue;
    summary[row.confidence_flag] = (summary[row.confidence_flag] || 0) + 1;
    fields.push({
      key: meta.key,
      section: meta.section,
      label: meta.label,
      type: meta.type,
      options: meta.options,
      raw_value: row.raw_value,
      corrected_value: row.corrected_value,
      flag: row.confidence_flag,
      reviewed_at: row.reviewed_at,
    });
  }

  return {
    submission: {
      id: s.id,
      claim_id: s.claim_id,
      status: s.status,
      failure_reason: s.failure_reason,
      created_at: s.created_at,
      updated_at: s.updated_at,
    },
    document: {
      id: s.document_id,
      original_filename: s.original_filename,
      mime_type: s.mime_type,
      size_bytes: Number(s.size_bytes),
      file_url: `/api/submissions/${s.id}/file`,
    },
    summary,
    fields,
  };
}

// Returns the scan bytes. With S3 later, this becomes a short-lived pre-signed URL.
async function getFile(id) {
  if (!isUuid(id)) throw new AppError(400, "Invalid submission id");

  const found = await db.query(
    `SELECT d.object_key, d.mime_type
       FROM claim_submissions s
       JOIN documents d ON d.id = s.document_id
      WHERE s.id = $1`,
    [id],
  );
  if (!found.rows.length) throw new AppError(404, "Submission not found");

  const { object_key: key, mime_type: mimeType } = found.rows[0];
  let buffer;
  try {
    buffer = await storage.read(key);
  } catch {
    throw new AppError(404, "File is missing from storage");
  }
  return { buffer, mimeType };
}

module.exports = { listSubmissions, getSubmission, getFile };
