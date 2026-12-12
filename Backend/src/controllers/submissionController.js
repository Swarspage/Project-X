const extractionService = require("../services/extractionService");

async function extract(req, res) {
  const result = await extractionService.runExtraction(req.params.id);
  res.json(result);
}

module.exports = { extract };
