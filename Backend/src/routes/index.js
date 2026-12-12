const router = require("express").Router();

router.use("/documents", require("./documents"));
router.use("/submissions", require("./submissions"));

module.exports = router;
