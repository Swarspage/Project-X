require("dotenv").config();
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Check Backend/.env");
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Without this, a dropped idle connection crashes the server
pool.on("error", (err) => {
  console.error("Unexpected DB pool error:", err.message);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
