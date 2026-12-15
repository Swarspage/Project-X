const submissionService = require("../services/submissionService");
const extractionService = require("../services/extractionService");
const reviewService = require("../services/reviewService");
const approvalService = require("../services/approvalService");

async function list(req, res) {
  const { status, page, limit } = req.query;
  res.json(await submissionService.listSubmissions({ status, page, limit }));
}

async function detail(req, res) {
  res.json(await submissionService.getSubmission(req.params.id));
}

async function file(req, res) {
  const { buffer, mimeType } = await submissionService.getFile(req.params.id);
  res.set({
    "Content-Type": mimeType,
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=300",
  });
  res.send(buffer);
}

async function extract(req, res) {
  res.json(await extractionService.runExtraction(req.params.id));
}

async function updateFields(req, res) {
  res.json(await reviewService.updateFields(req.params.id, req.body));
}

async function approve(req, res) {
  res.json(await approvalService.approve(req.params.id));
}

module.exports = { list, detail, file, extract, updateFields, approve };
