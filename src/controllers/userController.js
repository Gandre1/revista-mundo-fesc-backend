const db = require('../config/db');
const bcrypt = require('bcryptjs');
const isValidPassword = require('../utils/passwordValidation');

const allowedRoles = ['admin', 'editor', 'reviewer', 'author'];
const userFields = ['id', 'nombre', 'apellidos', 'email', 'role', 'is_active', 'afiliacion', 'pais', 'orcid', 'notificaciones', 'created_at', 'updated_at'];
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicUser = (user) => Object.fromEntries(
  userFields.filter((field) => user[field] !== undefined).map((field) => [field, user[field]])
);

const validEmail = (email) => typeof email === 'string' && emailPattern.test(email);

const getActiveAdminRows = async (connection) => {
  const [admins] = await connection.query(
    'SELECT id FROM users WHERE role = ? AND is_active = 1 ORDER BY id FOR UPDATE',
    ['admin']
  );
  return admins;
};

const getUserForUpdate = async (connection, userId) => {
  const [users] = await connection.query(
    'SELECT id, role, is_active FROM users WHERE id = ? FOR UPDATE',
    [userId]
  );
  return users[0] || null;
};

const withTransaction = async (res, errorMessage, action) => {
  let connection;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const result = await action(connection);
    if (result?.status) {
      await connection.rollback();
      return res.status(result.status).json({ message: result.message });
    }
    await connection.commit();
    return res.json(result);
  } catch (error) {
    if (connection) await connection.rollback();
    console.error(errorMessage, error);
    return res.status(500).json({ message: 'Error interno del servidor.' });
  } finally {
    if (connection) connection.release();
  }
};

exports.listUsers = async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : (
    typeof req.query.q === 'string' ? req.query.q.trim() : ''
  );
  const role = req.query.role;
  if (role !== undefined && !allowedRoles.includes(role)) {
    return res.status(400).json({ message: 'El rol solicitado no es válido.' });
  }

  const activeFilter = req.query.is_active ?? req.query.status;
  let isActive;
  if (activeFilter !== undefined) {
    if (['1', 'true', 'active'].includes(String(activeFilter).toLowerCase())) isActive = 1;
    else if (['0', 'false', 'inactive'].includes(String(activeFilter).toLowerCase())) isActive = 0;
    else return res.status(400).json({ message: 'El estado solicitado no es válido.' });
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
  const conditions = [];
  const values = [];
  if (search) {
    conditions.push('(nombre LIKE ? OR apellidos LIKE ? OR email LIKE ?)');
    values.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (role) {
    conditions.push('role = ?');
    values.push(role);
  }
  if (isActive !== undefined) {
    conditions.push('is_active = ?');
    values.push(isActive);
  }
  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  try {
    const [[count]] = await db.query(`SELECT COUNT(*) AS total FROM users ${whereClause}`, values);
    const [users] = await db.query(
      `SELECT ${userFields.join(', ')} FROM users ${whereClause}
       ORDER BY created_at DESC, id LIMIT ? OFFSET ?`,
      [...values, limit, (page - 1) * limit]
    );
    return res.json({
      users: users.map(publicUser),
      pagination: { page, limit, total: Number(count.total), totalPages: Math.ceil(Number(count.total) / limit) },
    });
  } catch (error) {
    console.error('Error al listar usuarios:', error);
    return res.status(500).json({ message: 'No fue posible listar los usuarios.' });
  }
};

exports.createUser = async (req, res) => {
  const body = req.body || {};
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
  const apellidos = typeof body.apellidos === 'string' ? body.apellidos.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = body.role === undefined ? 'author' : body.role;

  if (!nombre || !email || typeof body.password !== 'string' || !body.password) {
    return res.status(400).json({ message: 'Nombre, correo y contraseña son obligatorios.' });
  }
  if (!validEmail(email)) return res.status(400).json({ message: 'El correo electrónico no es válido.' });
  if (!allowedRoles.includes(role)) return res.status(400).json({ message: 'El rol solicitado no es válido.' });
  if (!isValidPassword(body.password)) {
    return res.status(400).json({ message: 'La contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial.' });
  }

  try {
    const [existingUsers] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existingUsers.length) return res.status(409).json({ message: 'El correo electrónico ya está registrado.' });

    const id = require('node:crypto').randomUUID();
    const password = await bcrypt.hash(body.password, 10);
    await db.query(
      `INSERT INTO users (id, nombre, apellidos, email, password, role, afiliacion, pais, orcid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, nombre, apellidos || null, email, password, role, body.afiliacion || null, body.pais || null, body.orcid || null]
    );
    const [users] = await db.query(
      `SELECT ${userFields.join(', ')} FROM users WHERE id = ? LIMIT 1`,
      [id]
    );
    return res.status(201).json({ message: 'Usuario creado correctamente.', user: publicUser(users[0]) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'El correo electrónico ya está registrado.' });
    }
    console.error('Error al crear usuario:', error);
    return res.status(500).json({ message: 'No fue posible crear el usuario.' });
  }
};

exports.updateUser = async (req, res) => {
  const editableFields = ['nombre', 'apellidos', 'email', 'afiliacion', 'pais', 'orcid'];
  const body = req.body || {};
  const updates = editableFields.filter((field) => Object.hasOwn(body, field));
  if (!updates.length) {
    return res.status(400).json({ message: 'Debes proporcionar al menos un dato editable.' });
  }

  const values = [];
  for (const field of updates) {
    let value = body[field];
    if (field === 'apellidos') {
      if (value !== null && typeof value !== 'string') {
        return res.status(400).json({ message: `${field} debe ser un texto.` });
      }
      value = typeof value === 'string' ? value.trim() : null;
    } else if (field === 'nombre' || field === 'email') {
      if (typeof value !== 'string' || !value.trim()) {
        return res.status(400).json({ message: `${field} no puede estar vacío.` });
      }
      value = value.trim();
    }
    if (field === 'email') {
      value = value.toLowerCase();
      if (!validEmail(value)) return res.status(400).json({ message: 'El correo electrónico no es válido.' });
    }
    values.push(value || null);
  }

  try {
    const [result] = await db.query(
      `UPDATE users SET ${updates.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`,
      [...values, req.params.id]
    );
    if (!result.affectedRows) return res.status(404).json({ message: 'Usuario no encontrado.' });
    const [users] = await db.query(
      `SELECT ${userFields.join(', ')} FROM users WHERE id = ? LIMIT 1`,
      [req.params.id]
    );
    return res.json({ message: 'Usuario actualizado correctamente.', user: publicUser(users[0]) });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'El correo electrónico ya está registrado.' });
    }
    console.error('Error al actualizar usuario:', error);
    return res.status(500).json({ message: 'No fue posible actualizar el usuario.' });
  }
};

exports.updateUserRole = async (req, res) => {
  const { role } = req.body || {};
  if (!allowedRoles.includes(role)) {
    return res.status(400).json({ message: 'El rol solicitado no es válido.' });
  }

  return withTransaction(res, 'Error al actualizar el rol del usuario:', async (connection) => {
    const activeAdmins = await getActiveAdminRows(connection);
    const user = await getUserForUpdate(connection, req.params.id);
    if (!user) return { status: 404, message: 'Usuario no encontrado.' };
    if (user.role === 'admin' && Number(user.is_active) === 1 && role !== 'admin' && activeAdmins.length <= 1) {
      return { status: 409, message: 'No se puede quitar el rol del último administrador activo.' };
    }
    await connection.query('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
    const [users] = await connection.query(
      `SELECT ${userFields.join(', ')} FROM users WHERE id = ? LIMIT 1`,
      [req.params.id]
    );
    return { message: 'Rol actualizado correctamente.', user: publicUser(users[0]) };
  });
};

exports.updateUserStatus = async (req, res) => {
  const { is_active: isActive } = req.body || {};
  if (![true, false, 1, 0].includes(isActive)) {
    return res.status(400).json({ message: 'is_active debe ser un valor booleano.' });
  }
  const activeValue = isActive === true || isActive === 1 ? 1 : 0;
  if (req.params.id === req.user.id && activeValue === 0) {
    return res.status(409).json({ message: 'No puedes desactivar tu propia cuenta.' });
  }

  return withTransaction(res, 'Error al actualizar el estado del usuario:', async (connection) => {
    const activeAdmins = await getActiveAdminRows(connection);
    const user = await getUserForUpdate(connection, req.params.id);
    if (!user) return { status: 404, message: 'Usuario no encontrado.' };
    if (user.role === 'admin' && Number(user.is_active) === 1 && activeValue === 0 && activeAdmins.length <= 1) {
      return { status: 409, message: 'No se puede desactivar al último administrador activo.' };
    }
    await connection.query('UPDATE users SET is_active = ? WHERE id = ?', [activeValue, req.params.id]);
    const [users] = await connection.query(
      `SELECT ${userFields.join(', ')} FROM users WHERE id = ? LIMIT 1`,
      [req.params.id]
    );
    return { message: activeValue ? 'Cuenta activada correctamente.' : 'Cuenta desactivada correctamente.', user: publicUser(users[0]) };
  });
};

// OBTENER PERFIL DEL USUARIO LOGUEADO
exports.getProfile = async (req, res) => {
  try {
    const userId = req.user.id;

    const [users] = await db.query(
      `SELECT id, nombre, apellidos, email, afiliacion, pais, orcid, notificaciones, created_at 
       FROM users 
       WHERE id = ?`,
      [userId]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado.' });
    }

    res.json({ user: users[0] });
  } catch (error) {
    console.error('Error al obtener perfil:', error);
    res.status(500).json({ message: 'Error interno del servidor.' });
  }
};

// ACTUALIZAR DATOS DEL PERFIL
exports.updateProfile = async (req, res) => {
  const userId = req.user.id;
  const { nombre, apellidos, afiliacion, pais, orcid, notificaciones } = req.body;

  try {
    // Validar que al menos envíe campos básicos obligatorios
    if (!nombre || !apellidos) {
      return res.status(400).json({ message: 'El nombre y los apellidos son obligatorios.' });
    }

    await db.query(
      `UPDATE users 
       SET nombre = ?, apellidos = ?, afiliacion = ?, pais = ?, orcid = ?, notificaciones = ? 
       WHERE id = ?`,
      [
        nombre,
        apellidos,
        afiliacion || null,
        pais || null,
        orcid || null,
        notificaciones !== undefined ? notificaciones : true,
        userId
      ]
    );

    res.json({
      message: 'Perfil actualizado correctamente.',
      user: {
        id: userId,
        nombre,
        apellidos,
        afiliacion,
        pais,
        orcid,
        notificaciones
      }
    });
  } catch (error) {
    console.error('Error al actualizar perfil:', error);
    res.status(500).json({ message: 'Error interno del servidor al actualizar perfil.' });
  }
};

exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword ||
      typeof newPassword !== 'string' || !newPassword) {
    return res.status(400).json({ message: 'La contraseña actual y la nueva son obligatorias.' });
  }
  if (!isValidPassword(newPassword)) {
    return res.status(400).json({
      message: 'La contraseña debe tener al menos 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial.',
    });
  }
  if (currentPassword === newPassword) {
    return res.status(400).json({ message: 'La nueva contraseña debe ser diferente de la actual.' });
  }

  try {
    const [users] = await db.query('SELECT password FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    if (users.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado.' });
    }
    if (!users[0].password || !(await bcrypt.compare(currentPassword, users[0].password))) {
      return res.status(400).json({ message: 'La contraseña actual es incorrecta.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.user.id]);
    return res.json({ message: 'Contraseña cambiada correctamente.' });
  } catch (error) {
    console.error('Error al cambiar contraseña:', error);
    return res.status(500).json({ message: 'No fue posible cambiar la contraseña.' });
  }
};