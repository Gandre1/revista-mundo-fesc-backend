const assert = require('node:assert/strict');
const http = require('node:http');
const Module = require('node:module');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

const controllerPath = require.resolve('../src/controllers/userController');
const authControllerPath = require.resolve('../src/controllers/authController');
const middlewarePath = require.resolve('../src/middlewares/authMiddleware');
const routesPath = require.resolve('../src/routes/userRoutes');
const state = { users: [] };

const cloneUsers = () => state.users.map((user) => ({ ...user }));
const findUser = (id) => state.users.find((user) => user.id === id);
const db = {
  async query(sql, values = []) {
    const normalized = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (normalized.startsWith('select id, role, email, is_active from users where id')) {
      const user = findUser(values[0]);
      return [[user ? { id: user.id, role: user.role, email: user.email, is_active: user.is_active } : null].filter(Boolean)];
    }
    if (normalized.startsWith('select id, role, is_active from users where id')) {
      const user = findUser(values[0]);
      return [[user ? { id: user.id, role: user.role, is_active: user.is_active } : null].filter(Boolean)];
    }
    if (normalized.startsWith('select id from users where role = ? and is_active = 1')) {
      return [[state.users.filter((user) => user.role === values[0] && user.is_active === 1).map(({ id }) => ({ id }))]];
    }
    if (normalized.startsWith('select * from users where email')) {
      return [[state.users.find((user) => user.email === values[0]) || null].filter(Boolean)];
    }
    if (normalized.startsWith('select id from users where email')) {
      return [[state.users.some((user) => user.email === values[0]) ? { id: 'existing' } : null].filter(Boolean)];
    }
    if (normalized.startsWith('insert into users')) {
      const [id, nombre, apellidos, email, password, role, afiliacion, pais, orcid] = values;
      state.users.push({
        id, nombre, apellidos, email, password, role, is_active: 1, afiliacion, pais, orcid,
        notificaciones: 1, created_at: '2026-01-01', updated_at: '2026-01-01',
      });
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('select count(*) as total from users')) {
      const rows = filteredUsers(normalized, values);
      return [[{ total: rows.length }]];
    }
    if (normalized.startsWith('select id, nombre, apellidos, email, role, is_active')) {
      if (normalized.includes('where id = ?')) {
        return [[findUser(values[0]) || null].filter(Boolean)];
      }
      const filterValues = values.slice(0, -2);
      const rows = filteredUsers(normalized, filterValues);
      const limit = values[values.length - 2];
      const offset = values[values.length - 1];
      return [rows.slice(offset, offset + limit)];
    }
    if (normalized.startsWith('update users set') && !normalized.includes('password')) {
      const setClause = normalized.slice('update users set '.length, normalized.indexOf(' where id'));
      const fields = setClause.split(', ').map((part) => part.split(' = ')[0]);
      const id = values[values.length - 1];
      const user = findUser(id);
      if (!user) return [{ affectedRows: 0 }];
      fields.forEach((field, index) => { user[field] = values[index]; });
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Consulta no contemplada: ${normalized}`);
  },
  async getConnection() {
    let beforeTransaction;
    return {
      async beginTransaction() { beforeTransaction = cloneUsers(); },
      async commit() {},
      async rollback() { state.users = beforeTransaction; },
      release() {},
      query: (...args) => db.query(...args),
    };
  },
};

function filteredUsers(sql, values) {
  let rows = [...state.users];
  if (sql.includes('nombre like ?')) {
    const search = values[0].replace(/%/g, '').toLowerCase();
    rows = rows.filter((user) => `${user.nombre} ${user.apellidos} ${user.email}`.toLowerCase().includes(search));
    values = values.slice(3);
  }
  if (sql.includes('role = ?')) {
    rows = rows.filter((user) => user.role === values[0]);
    values = values.slice(1);
  }
  if (sql.includes('is_active = ?')) rows = rows.filter((user) => user.is_active === values[values.length - 1]);
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

const bcrypt = {
  async hash(password) { return `hashed:${password}`; },
  async compare(password, hashed) { return hashed === `hashed:${password}`; },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../config/db' && [controllerPath, authControllerPath, middlewarePath].includes(parent.filename)) return db;
  if (request === '../middlewares/auditMiddleware' && parent.filename === routesPath) {
    return () => (req, res, next) => next();
  }
  if (request === 'bcryptjs' && [controllerPath, authControllerPath].includes(parent.filename)) return bcrypt;
  return originalLoad.call(this, request, parent, isMain);
};
const userRoutes = require(routesPath);
const authController = require(authControllerPath);
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api/users', userRoutes);
let server;
let baseUrl;
const originalJwtSecret = process.env.JWT_SECRET;
const testSecret = 'user-management-test-secret';

test.before(async () => {
  process.env.JWT_SECRET = testSecret;
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
});

test.beforeEach(() => {
  state.users = [
    { id: 'admin-1', nombre: 'Admin', apellidos: 'Principal', email: 'admin@fesc.edu.co', password: 'hashed:Admin123!', role: 'admin', is_active: 1, created_at: '2026-01-01' },
    { id: 'author-1', nombre: 'Ana', apellidos: 'Autora', email: 'ana@example.org', password: 'hashed:Author123!', role: 'author', is_active: 1, created_at: '2026-01-02' },
    { id: 'inactive-1', nombre: 'Inactivo', apellidos: 'Usuario', email: 'off@example.org', password: 'hashed:Author123!', role: 'author', is_active: 0, created_at: '2026-01-03' },
  ];
});

function headersFor(role, id = `${role}-1`) {
  const token = jwt.sign({ id, role }, testSecret);
  return { Authorization: `Bearer ${token}` };
}

async function request(path, { method = 'GET', role = 'admin', id = `${role}-1`, body } = {}) {
  const response = await fetch(`${baseUrl}/api/users${path}`, {
    method,
    headers: { ...headersFor(role, id), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

test('admin can list and search users without exposing credentials', async () => {
  const result = await request('/?search=ana&is_active=true');
  assert.equal(result.status, 200);
  assert.equal(result.body.users.length, 1);
  assert.equal(result.body.users[0].email, 'ana@example.org');
  assert.equal('password' in result.body.users[0], false);
  assert.equal('password_hash' in result.body.users[0], false);
  assert.deepEqual(result.body.pagination, { page: 1, limit: 50, total: 1, totalPages: 1 });
});

test('admin can create and edit users using validated data', async () => {
  const created = await request('/', {
    method: 'POST',
    body: { nombre: '  Bea ', apellidos: 'Editora', email: 'BEA@FESC.EDU.CO', password: 'Secure123!', role: 'editor' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.user.nombre, 'Bea');
  assert.equal(created.body.user.email, 'bea@fesc.edu.co');
  assert.equal(created.body.user.role, 'editor');
  assert.equal('password' in created.body.user, false);

  const edited = await request(`/${created.body.user.id}`, {
    method: 'PUT',
    body: { nombre: 'Beatriz', email: 'bea2@fesc.edu.co', apellidos: '' },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.user.nombre, 'Beatriz');
  assert.equal(edited.body.user.email, 'bea2@fesc.edu.co');
  assert.equal(edited.body.user.apellidos, null);
});

test('admin can change roles and activate or deactivate other accounts', async () => {
  const role = await request('/author-1/role', { method: 'PATCH', body: { role: 'reviewer' } });
  assert.equal(role.status, 200);
  assert.equal(role.body.user.role, 'reviewer');

  const deactivated = await request('/author-1/status', { method: 'PATCH', body: { is_active: false } });
  assert.equal(deactivated.status, 200);
  assert.equal(deactivated.body.user.is_active, 0);

  const activated = await request('/author-1/status', { method: 'PATCH', body: { is_active: true } });
  assert.equal(activated.status, 200);
  assert.equal(activated.body.user.is_active, 1);
});

test('non-admin users receive 403 for user administration', async () => {
  const result = await request('/', { role: 'author', id: 'author-1' });
  assert.equal(result.status, 403);
});

test('regular users can still update their own profile', async () => {
  const result = await request('/profile', {
    method: 'PUT',
    role: 'author',
    id: 'author-1',
    body: { nombre: 'Ana María', apellidos: 'Autora', notificaciones: true },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.user.nombre, 'Ana María');
});

test('last active administrator cannot demote itself and an administrator cannot disable itself', async () => {
  const demoted = await request('/admin-1/role', { method: 'PATCH', body: { role: 'editor' } });
  assert.equal(demoted.status, 409);
  const selfDisabled = await request('/admin-1/status', { method: 'PATCH', body: { is_active: false } });
  assert.equal(selfDisabled.status, 409);
});

test('inactive accounts cannot use existing tokens or start new sessions', async () => {
  const response = await fetch(`${baseUrl}/api/users/profile`, { headers: headersFor('author', 'inactive-1') });
  assert.equal(response.status, 401);

  const loginResponse = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await authController.login(
    { body: { email: 'off@example.org', password: 'Author123!' } },
    loginResponse
  );
  assert.equal(loginResponse.statusCode, 403);
});

test.after(() => {
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
});
