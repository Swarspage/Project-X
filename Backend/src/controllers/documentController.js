const documentService = require("../services/documentService");

// Express 5 forwards errors from async handlers, so no try/catch is needed here.
// req.body can be undefined when the request is not multipart, hence the "?.".
async function upload(req, res) {
  const result = await documentService.createDocument({
    file: req.file,
    sourceChannel: req.body?.source_channel,
  });
  res.status(201).json(result);
}

module.exports = { upload };
