const inventory = require("./field_inventory.json");

// Groups fields by form section (A to F).
// Section F bills are flattened to match the DB columns: bill_1_bill_no ... bill_4_amount
function build() {
  const bySection = {};
  const add = (section, field) => {
    if (!bySection[section]) bySection[section] = [];
    bySection[section].push(field);
  };

  for (const f of inventory.fields) {
    add(f.section, {
      key: f.key,
      label: f.label,
      type: f.type,
      options: f.options || null,
    });
  }

  for (const table of inventory.tables) {
    for (let i = 1; i <= table.max_rows_on_form; i++) {
      for (const col of table.columns) {
        if (col.key === "sr_no") continue;
        add(table.section, {
          key: `bill_${i}_${col.key}`,
          label: `Bill row ${i} - ${col.label}`,
          type: col.type,
          options: null,
        });
      }
    }
  }

  return bySection;
}

const BY_SECTION = build();
const SECTIONS = Object.keys(BY_SECTION).sort();

// All fields in form order (A to F), each with its section attached
const ORDERED = SECTIONS.flatMap((s) =>
  BY_SECTION[s].map((f) => ({ section: s, ...f })),
);

module.exports = {
  SECTIONS,
  getFieldsBySection: () => BY_SECTION,
  getOrderedFields: () => ORDERED,
};
