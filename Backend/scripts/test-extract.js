// Usage (from the Backend folder):
//   node scripts/test-extract.js path/to/form.jpg [answers.json]
// Use FAKE forms only.

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { extractAll } = require("../src/services/geminiExtractor");
const { getFieldsBySection } = require("../src/schema/fields");

const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
};

// Ignore case and spaces when comparing
const norm = (s) =>
  String(s ?? "")
    .toUpperCase()
    .replace(/\s+/g, "");

async function main() {
  const [filePath, answersPath] = process.argv.slice(2);
  if (!filePath) {
    console.error(
      "Usage: node scripts/test-extract.js <image-or-pdf> [answers.json]",
    );
    process.exit(1);
  }
  const mimeType = MIME[path.extname(filePath).toLowerCase()];
  if (!mimeType) {
    console.error("Use a .jpg, .jpeg, .png or .pdf file.");
    process.exit(1);
  }

  const buffer = fs.readFileSync(filePath);
  const answers = answersPath
    ? JSON.parse(fs.readFileSync(answersPath, "utf8"))
    : null;

  console.log(`Model: ${process.env.GEMINI_MODEL}`);
  const started = Date.now();
  const results = await extractAll({ buffer, mimeType });
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);

  const rows = [];
  const stats = {}; // per field type: { total, ok, silent }
  const flagCount = { clear: 0, unclear: 0, empty: 0 };

  for (const r of results) {
    for (const f of getFieldsBySection()[r.section]) {
      const { value, flag } = r.fields[f.key];
      flagCount[flag]++;
      const row = { section: r.section, key: f.key, value, flag };

      if (answers && f.key in answers) {
        const ok =
          f.type === "date"
            ? String(answers[f.key]).replace(/\D/g, "") ===
              value.replace(/\D/g, "")
            : norm(answers[f.key]) === norm(value);
        row.check = ok ? "OK" : `WANT: ${answers[f.key]}`;
        const s =
          stats[f.type] || (stats[f.type] = { total: 0, ok: 0, silent: 0 });
        s.total++;
        if (ok) s.ok++;
        else if (flag !== "unclear") s.silent++; // wrong and not sent to review
      }
      rows.push(row);
    }
  }

  console.table(rows);
  console.log("Flags:", flagCount);

  if (answers) {
    console.log("\nAccuracy by field type:");
    const table = {};
    for (const [type, s] of Object.entries(stats)) {
      table[type] = {
        checked: s.total,
        correct: s.ok,
        "accuracy %": Math.round((s.ok / s.total) * 100),
        "wrong but flagged clear": s.silent,
      };
    }
    console.table(table);
    console.log(
      '"wrong but flagged clear" is the number that matters. Those errors skip review.',
    );
  }
}

main().catch((err) => {
  console.error("FAILED:", err.message);
  process.exit(1);
});
