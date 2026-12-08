const router = require("express").Router();

router.use("/documents", require("./documents"));

module.exports = router;
