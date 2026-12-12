const router = require("express").Router();
const submissionController = require("../controllers/submissionController");

// POST /api/submissions/:id/extract
router.post("/:id/extract", submissionController.extract);

module.exports = router;
