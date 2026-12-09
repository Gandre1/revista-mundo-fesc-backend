const express = require('express');
const authenticateToken = require('../middlewares/authMiddleware');
const visitsController = require('../controllers/visitsController');

const router = express.Router();

const requireEditorialRole = (req, res, next) => {
  if (!['admin', 'editor'].includes(req.user?.role)) {
    return res.status(403).json({ message: 'No tienes permisos para consultar las estadísticas.' });
  }
  return next();
};

router.use(authenticateToken, requireEditorialRole);
router.get('/visits', visitsController.getVisitSummary);

module.exports = router;
