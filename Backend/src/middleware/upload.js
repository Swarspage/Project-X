const multer = require("multer");

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

// Reads one file from the form field named "file" into memory (req.file.buffer)
const uploadSingle = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
}).single("file");

module.exports = { uploadSingle, MAX_BYTES };
