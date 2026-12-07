const express = require("express");
const db = require("./src/config/db");

const app = express();

app.get("/health/db", async (req, res) => {
  try {
    const { rows } = await db.query("SELECT NOW() AS now");
    res.json({ ok: true, time: rows[0].now });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false });
  }
});

app.listen(3000, () => console.log("Server on 3000"));
