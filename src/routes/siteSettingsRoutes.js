const express = require('express');
const router = express.Router();
const authenticateToken = require('../middlewares/authMiddleware');
const auditMiddleware = require('../middlewares/auditMiddleware');
const siteSettingsController = require('../controllers/siteSettingsController');

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Solo un administrador puede gestionar la configuración del sitio.' });
  }
  return next();
};

router.get('/', authenticateToken, requireAdmin, siteSettingsController.getSettings);
router.put(
  '/',
  authenticateToken,
  requireAdmin,
  auditMiddleware({ targetModel: 'SiteSettings', getTargetId: () => '1' }),
  siteSettingsController.updateSettings
);

module.exports = router;
