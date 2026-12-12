const { GoogleGenAI } = require("@google/genai");
const { SECTIONS, getFieldsBySection } = require("../schema/fields");

// Only this file knows about Gemini. To add Textract later, write a second
// extractor with the same extractAll() shape and pick one in extractionService.

const PROVIDER = "gemini";
const FLAGS = ["clear", "unclear", "empty"];

const SECTION_TITLES = {
  A: "Section A - Details of primary insured",
  B: "Section B - Details of insurance history",
  C: "Section C - Details of insured person hospitalised",
  D: "Section D - Details of hospitalization",
  E: "Section E - Details of claim, including the claim documents check list",
  F: "Section F - Details of bills enclosed (a table with up to 4 rows)",
};

let client;

function getClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing. Check Backend/.env");
  }
  if (!process.env.GEMINI_MODEL) {
    throw new Error("GEMINI_MODEL is missing. Check Backend/.env");
  }
  if (!client) {
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }
  return client;
}

// Per-field hint, placed in the schema description (not repeated in the prompt)
function describeField(f) {
  switch (f.type) {
    case "yes_no":
      return `${f.label}. "yes" if the Yes box is ticked, "no" if the No box is ticked, otherwise empty.`;
    case "checkbox":
      return `${f.label}. "checked" if the box is ticked, "unchecked" if not.`;
    case "choice":
      return `${f.label}. Exactly one of: ${f.options.join(", ")}. Empty if none is ticked.`;
    case "multi_choice":
      return `${f.label}. Comma-separated list from: ${f.options.join(", ")}. Empty if none is ticked.`;
    case "date":
      return `${f.label}. Date as written, in DD/MM/YYYY order.`;
    case "time":
      return `${f.label}. Time as written, in HH:MM order.`;
    case "amount":
    case "integer":
      return `${f.label}. Digits as written. No currency sign.`;
    default:
      return `${f.label}. Text exactly as written.`;
    case "date":
      return `${f.label}. Digits exactly as written in the boxes.
  Do not add slashes, dashes or spaces.
  Do not add or remove leading zeros.`;

    case "time":
      return `${f.label}. Time exactly as written,
  including AM or PM where present.`;
  }
}

function buildSchema(section) {
  const fields = getFieldsBySection()[section];
  const properties = {};
  for (const f of fields) {
    properties[f.key] = {
      type: "object",
      description: describeField(f),
      properties: {
        value: { type: "string" },
        flag: { type: "string", enum: FLAGS },
      },
      required: ["value", "flag"],
    };
  }
  return { type: "object", properties, required: fields.map((f) => f.key) };
}

function buildPrompt(section) {
  return `You are reading a scanned, handwritten insurance claim form (HDFC ERGO Claim Form Part A).
Extract only: ${SECTION_TITLES[section]}.

Rules:
- Copy exactly what is written. Do not correct spelling. Do not guess. Do not infer a value from another field.
- Handwriting is in block letters inside boxes. Read each box from left to right.
- If a field is blank, set value to "" and flag to "empty".
- If you can read a value but are unsure of any character, give your best reading and set flag to "unclear".
- Use flag "clear" only when every character is clearly legible.
- Printed placeholder text such as SURNAME or DD MM YYYY is not handwriting. Ignore it.
- Use only information from this section.
- A dash or a line through a box means the field is blank.
- Decide ticked options only from tick marks inside boxes. Text written in a "Please specify" field does not tick any box.
- Check each option on its own line. Do not assume neighbouring options share the same state.
- Characters in consecutive boxes form one continuous string. Do not put spaces between them. Use a space only where a box is left empty between two words.`;
}

async function callGemini({ buffer, mimeType, section }) {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType, data: buffer.toString("base64") } },
          { text: buildPrompt(section) },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: buildSchema(section),
      temperature: 0,
    },
  });

  try {
    return JSON.parse(response.text);
  } catch {
    throw new Error(`Gemini returned invalid JSON for section ${section}`);
  }
}

// True if a value cannot be valid for its field type. Used only to send the
// field to review. It never rejects anything.
function looksWrong(f, value) {
  if (!value) return false;
  const v = value.toLowerCase();
  switch (f.type) {
    case "date":
      return value.replace(/\D/g, "").length !== 8;
    case "yes_no":
      return !["yes", "no"].includes(v);
    case "checkbox":
      return !["checked", "unchecked"].includes(v);
    case "choice":
      return !f.options.some((o) => o.toLowerCase() === v);
    case "multi_choice":
      return v
        .split(",")
        .some((p) => !f.options.some((o) => o.toLowerCase() === p.trim()));
    default:
      return false;
  }
}

const COMPACT_KEYS = new Set([
  "policy_no",
  "certificate_no",
  "company_tpa_id",
  "pin_code",
  "phone_no",
  "other_policy_no",
  "patient_pin_code",
  "patient_phone_no",
  "patient_mobile_no",
]);

function cleanValue(f, value) {
  if (COMPACT_KEYS.has(f.key) || f.type === "amount" || f.type === "integer") {
    return value.replace(/\s+/g, "");
  }
  if (f.type === "date") {
    const d = value.replace(/\D/g, "");
    if (d.length === 8)
      return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  }
  return value;
}

// Keeps only expected keys. A missing or malformed field becomes "unclear",
// so a reviewer sees it instead of it silently passing.
function normalize(section, parsed) {
  const fields = {};
  for (const f of getFieldsBySection()[section]) {
    const item = parsed[f.key];
    if (item && typeof item.value === "string") {
      const value = cleanValue(f, item.value.trim());
      let flag = FLAGS.includes(item.flag) ? item.flag : "unclear";
      if (flag === "clear" && looksWrong(f, value)) flag = "unclear";
      fields[f.key] = { value, flag };
    } else {
      fields[f.key] = { value: "", flag: "unclear" };
    }
  }
  return fields;
}

async function extractSection({ buffer, mimeType, section }) {
  if (mimeType === "image/tiff") {
    throw new Error(
      "TIFF is not supported by the Gemini extractor yet. Convert it to PNG or JPEG first.",
    );
  }
  let parsed;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      parsed = await callGemini({ buffer, mimeType, section });
      break;
    } catch (err) {
      if (attempt === 3) throw err;
      console.warn(`Section ${section} failed (${attempt}/3). Retrying.`);
      await new Promise((r) => setTimeout(r, attempt * 4000));
    }
  }

  return {
    section,
    provider: PROVIDER,
    model: process.env.GEMINI_MODEL,
    fields: normalize(section, parsed),
    raw: parsed,
  };
}

// One call per section, one after another. Parallel calls can hit rate limits.
async function extractAll({ buffer, mimeType }) {
  const results = [];
  for (const section of SECTIONS) {
    results.push(await extractSection({ buffer, mimeType, section }));
  }
  return results;
}

module.exports = { extractAll, extractSection };
