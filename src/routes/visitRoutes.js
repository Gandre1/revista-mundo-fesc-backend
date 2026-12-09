const express = require('express');
const visitsController = require('../controllers/visitsController');

const router = express.Router();

router.get('/', visitsController.getVisitSummary);
router.post('/', visitsController.recordVisit);

module.exports = router;
