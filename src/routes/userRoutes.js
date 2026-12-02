const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const authenticateToken = require('../middlewares/authMiddleware');
const auditMiddleware = require('../middlewares/auditMiddleware');

router.use(authenticateToken);

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Solo un administrador puede gestionar usuarios.' });
  }
  return next();
};

router.get('/profile', userController.getProfile);
router.put('/profile', auditMiddleware({ targetModel: 'User' }), userController.updateProfile);
router.put('/change-password', userController.changePassword);

router.get('/', requireAdmin, userController.listUsers);
router.post('/', requireAdmin, auditMiddleware({ targetModel: 'User' }), userController.createUser);
router.put('/:id', requireAdmin, auditMiddleware({ targetModel: 'User' }), userController.updateUser);
router.patch('/:id/role', requireAdmin, auditMiddleware({ targetModel: 'User' }), userController.updateUserRole);
router.patch('/:id/status', requireAdmin, auditMiddleware({ targetModel: 'User' }), userController.updateUserStatus);

module.exports = router;