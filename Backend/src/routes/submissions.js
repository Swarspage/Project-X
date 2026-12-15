const router = require("express").Router();
const submissionController = require("../controllers/submissionController");

router.get("/", submissionController.list); // GET  /api/submissions?status=needs_review&page=1&limit=20
router.get("/:id", submissionController.detail); // GET  /api/submissions/:id
router.get("/:id/file", submissionController.file); // GET  /api/submissions/:id/file
router.post("/:id/extract", submissionController.extract); // POST /api/submissions/:id/extract
router.patch("/:id/fields", submissionController.updateFields); // PATCH /api/submissions/:id/fields
router.post("/:id/approve", submissionController.approve);

module.exports = router;
