const multer = require("multer");
const AppError = require("../utils/AppError");

function notFound(req, res) {
  res.status(404).json({ error: "Not found" });
}

// Express needs all 4 arguments to treat this as an error handler
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, ...err.extra });
  }
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "File is over 10 MB." });
  }
  if (err instanceof multer.MulterError) {
    return res
      .status(400)
      .json({ error: 'Send exactly one file in the field named "file".' });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }

  console.error(err);
  res.status(500).json({ error: "Server error" });
}

module.exports = { notFound, errorHandler };
