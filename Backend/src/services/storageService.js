const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const BACKEND_ROOT = path.join(__dirname, "..", "..");
const BUCKET = "local"; // becomes the real S3 bucket name later

// uploads/YYYY/MM/<uuid>_<safe name>
function buildKey(originalName) {
  const safeName = path.basename(originalName).replace(/[^\w.\-]/g, "_");
  const now = new Date();
  return path.posix.join(
    "uploads",
    String(now.getFullYear()),
    String(now.getMonth() + 1).padStart(2, "0"),
    `${crypto.randomUUID()}_${safeName}`,
  );
}

async function save(key, buffer) {
  const fullPath = path.join(BACKEND_ROOT, key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
}

async function read(key) {
  return fs.readFile(path.join(BACKEND_ROOT, key));
}

// Never throws. Used to clean up after a failed insert.
async function remove(key) {
  await fs.unlink(path.join(BACKEND_ROOT, key)).catch(() => {});
}

module.exports = { BUCKET, buildKey, save, read, remove };
