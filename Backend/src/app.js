const express = require("express");
const db = require("./config/db");
const routes = require("./routes");

const app = express();
app.use(express.json());

app.get("/health/db", async (req, res) => {
  try {
    const { rows } = await db.query("SELECT NOW() AS now");
    res.json({ ok: true, time: rows[0].now });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
  }
});

app.use("/api", routes);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

module.exports = app;
