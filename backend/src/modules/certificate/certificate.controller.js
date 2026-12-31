const ApiResponse = require('../../common/ApiResponse');
const certificateService = require('./certificate.service');

async function mine(req, res) {
  const data = await certificateService.listMine(req.user);
  res.json(ApiResponse.ok(data));
}

async function verify(req, res) {
  const data = await certificateService.verify(req.params.certId);
  res.json(ApiResponse.ok(data));
}

async function pdf(req, res) {
  const { buffer, filename } = await certificateService.getPdf(req.params.certId, req.user);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

module.exports = { mine, verify, pdf };
