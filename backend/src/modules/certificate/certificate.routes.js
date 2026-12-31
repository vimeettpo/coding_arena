const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const controller = require('./certificate.controller');

const router = express.Router();

router.get('/my', requireAuth, controller.mine);
router.get('/verify/:certId', controller.verify); // public: used by the QR code
router.get('/:certId/pdf', requireAuth, controller.pdf);

module.exports = router;
