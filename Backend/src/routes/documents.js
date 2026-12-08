const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const db = require("../config/db");

const router = express.Router();
const BACKEND_ROOT = path.join(__dirname, "..", "..");
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
});

//Async Error handling
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

//Check actual file types
const detectType = (buf) => {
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
};

router.post(
  "/",
  upload.single("file"),
  wrap(async (req, res) => {
    if (!req.file) {
      return res
        .status(400)
        .json({ error: 'No file. Send it in the field named "file".' });
    }

    const buf = req.file.buffer;
    const mime = detectType(buf);
    if (!mime) {
      return res
        .status(415)
        .json({ error: "Only PDF, TIFF, JPEG and PNG are allowed." });
    }

    const channel =
      req.body.source_channel === "manual_form" ? "manual_form" : "scan";
    const checksum = crypto.createHash("sha256").update(buf).digest("hex");

    // Handle duplicate files
    const dup = await db.query(
      "SELECT id FROM documents WHERE checksum_sha256 = $1",
      [checksum],
    );
    if (dup.rows.length) {
      return res
        .status(409)
        .json({ error: "Duplicate file", document_id: dup.rows[0].id });
    }

    //storing file in uploads. and naming convention
    const safeName = path
      .basename(req.file.originalname)
      .replace(/[^\w.\-]/g, "_");
    const now = new Date();
    const key = path.posix.join(
      "uploads", //folder name
      String(now.getFullYear()),
      String(now.getMonth() + 1).padStart(2, "0"),
      `${crypto.randomUUID()}_${safeName}`,
    );
    const fullPath = path.join(BACKEND_ROOT, key);

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buf);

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
          path.basename(req.file.originalname),
          mime,
          buf.length,
          "local",
          key,
          checksum,
        ],
      );
      const sub = await client.query(
        "INSERT INTO claim_submissions (document_id) VALUES ($1) RETURNING id, status",
        [doc.rows[0].id],
      );
      await client.query("COMMIT");

      return res.status(201).json({
        document_id: doc.rows[0].id,
        submission_id: sub.rows[0].id,
        status: sub.rows[0].status,
      });
    } catch (err) {
      if (client) await client.query("ROLLBACK").catch(() => {});
      await fs.unlink(fullPath).catch(() => {}); // remove the orphan file
      if (err.code === "23505") {
        return res.status(409).json({ error: "Duplicate file" });
      }
      throw err;
    } finally {
      if (client) client.release();
    }
  }),
);

//error handling
router.use((err, req, res, next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "File is over 10 MB." });
  }
  if (err instanceof multer.MulterError) {
    return res
      .status(400)
      .json({ error: 'Send exactly one file in the field named "file".' });
  }
  console.error(err);
  res.status(500).json({ error: "Upload failed" });
});
