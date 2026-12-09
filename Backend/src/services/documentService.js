const crypto = require("crypto");
const path = require("path");
const db = require("../config/db");
const storage = require("./storageService");
const AppError = require("../utils/AppError");

// Real file type from the first bytes. The type the client sends can be faked.
function detectType(buf) {
  const head = buf.subarray(0, 4);

  if (head.toString("latin1") === "%PDF") return "application/pdf";
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
    return "image/jpeg";
  if (head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (
    head.equals(Buffer.from([0x49, 0x49, 0x2a, 0x00])) ||
    head.equals(Buffer.from([0x4d, 0x4d, 0x00, 0x2a]))
  ) {
    return "image/tiff";
  }
  return null;
}

async function createDocument({ file, sourceChannel }) {
  if (!file) {
    throw new AppError(400, 'No file. Send it in the field named "file".');
  }

  const buf = file.buffer;
  const mime = detectType(buf);
  if (!mime) {
    throw new AppError(415, "Only PDF, TIFF, JPEG and PNG are allowed.");
  }

  const channel = sourceChannel === "manual_form" ? "manual_form" : "scan";
  const checksum = crypto.createHash("sha256").update(buf).digest("hex");

  // Same file uploaded before? Stop before writing anything to disk.
  const dup = await db.query(
    "SELECT id FROM documents WHERE checksum_sha256 = $1",
    [checksum],
  );
  if (dup.rows.length) {
    throw new AppError(409, "Duplicate file", { document_id: dup.rows[0].id });
  }

  const key = storage.buildKey(file.originalname);
  await storage.save(key, buf);

  // Both rows succeed together or neither is saved.
  let client;
  try {
    client = await db.pool.connect();
    await client.query("BEGIN");

    const doc = await client.query(
      `INSERT INTO documents
         (source_channel, original_filename, mime_type, size_bytes, bucket, object_key, checksum_sha256)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        channel,
        path.basename(file.originalname),
        mime,
        buf.length,
        storage.BUCKET,
        key,
        checksum,
      ],
    );
    const sub = await client.query(
      "INSERT INTO claim_submissions (document_id) VALUES ($1) RETURNING id, status, claim_id",
      [doc.rows[0].id],
    );

    await client.query("COMMIT");

    return {
      document_id: doc.rows[0].id,
      submission_id: sub.rows[0].id,
      claim_id: sub.rows[0].claim_id,
      status: sub.rows[0].status,
    };
  } catch (err) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    await storage.remove(key); // remove the orphan file

    // Two identical uploads at the same moment: the DB UNIQUE rule caught the second
    if (err.code === "23505") throw new AppError(409, "Duplicate file");
    throw err;
  } finally {
    if (client) client.release();
  }
}

module.exports = { createDocument };
