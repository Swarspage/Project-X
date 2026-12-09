const router = require("express").Router();
const { uploadSingle } = require("../middleware/upload");
const documentController = require("../controllers/documentController");

// POST /api/documents
router.post("/", uploadSingle, documentController.upload);

module.exports = router;
