const jwt = require('jsonwebtoken');
const db = require('../config/db');

module.exports = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Formato: "Bearer TOKEN"

  if (!token) {
    const devRole = req.headers['x-dev-role'];
    const mockAuthEnabled =
      process.env.NODE_ENV !== 'production' &&
      process.env.DEV_AUTH_BYPASS === 'true';
    const allowedRoles = ['admin', 'editor', 'reviewer', 'author'];

    if (mockAuthEnabled && allowedRoles.includes(devRole)) {
      const mockUserIds = {
        author: '7d9cc614-f3d1-4d41-8ddf-17fe42ba05ad',
        editor: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        reviewer: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        admin: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      };
      req.user = {
        id: mockUserIds[devRole],
        role: devRole,
        email: `mock-${devRole}@localhost`,
      };
      return next();
    }

    return res.status(401).json({ message: 'Acceso denegado. No se proporcionó un token de autenticación.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!decoded.id) {
      return res.status(403).json({ message: 'Token inválido o expirado.' });
    }
    const [users] = await db.query(
      'SELECT id, role, email, is_active FROM users WHERE id = ? LIMIT 1',
      [decoded.id]
    );
    if (users.length === 0 || Number(users[0].is_active) !== 1) {
      return res.status(401).json({ message: 'La cuenta no existe o está desactivada.' });
    }
    req.user = { id: users[0].id, role: users[0].role, email: users[0].email };
    return next();
  } catch (error) {
    if (error.name !== 'TokenExpiredError' && error.name !== 'JsonWebTokenError' && error.name !== 'NotBeforeError') {
      console.error('Error al validar el estado de autenticación:', error);
      return res.status(500).json({ message: 'No fue posible validar la sesión.' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'La sesión ha expirado. Inicia sesión nuevamente.' });
    }
    return res.status(403).json({ message: 'Token inválido o expirado.' });
  }
};