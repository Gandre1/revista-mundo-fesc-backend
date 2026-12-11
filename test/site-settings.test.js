const assert = require('node:assert/strict');
const express = require('express');
const Module = require('node:module');
const test = require('node:test');

const controllerPath = require.resolve('../src/controllers/siteSettingsController');
const publicRoutesPath = require.resolve('../src/routes/publicRoutes');
const managementRoutesPath = require.resolve('../src/routes/siteSettingsRoutes');
const state = {
  settings: {
    journal_name: 'Mundo FESC',
    tagline: 'Revista científica',
    issn: '',
    description: 'Revista científica de la FESC.',
    scope: 'Investigación y reflexión académica.',
    editorial_committee: '',
    author_guidelines: '',
    contact_email: '',
    featured_notice: '',
    primary_contact_name: '',
    primary_contact_email: '',
    primary_contact_phone: '',
    primary_contact_affiliation: '',
    primary_contact_address: '',
    technical_contact_name: '',
    technical_contact_email: '',
    technical_contact_phone: '',
    editorial_policies: '[{"title":"Peer review","content":"Double blind","is_active":true,"display_order":0}]',
    updated_at: '2026-01-01 00:00:00',
  },
  calls: [],
};

const db = {
  async query(sql, values = []) {
    const normalizedSql = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    state.calls.push({ sql: normalizedSql, values });
    if (normalizedSql.startsWith('select') && normalizedSql.includes('from site_settings')) {
      return [[{ ...state.settings }]];
    }
    if (normalizedSql.startsWith('update site_settings')) {
      const fields = [
        'journal_name',
        'tagline',
        'issn',
        'description',
        'scope',
        'editorial_committee',
        'author_guidelines',
        'contact_email',
        'featured_notice',
        'primary_contact_name',
        'primary_contact_email',
        'primary_contact_phone',
        'primary_contact_affiliation',
        'primary_contact_address',
        'technical_contact_name',
        'technical_contact_email',
        'technical_contact_phone',
        'editorial_policies',
      ];
      state.settings = {
        ...state.settings,
        ...Object.fromEntries(fields.map((field, index) => [field, values[index]])),
      };
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Consulta no contemplada en la prueba: ${normalizedSql}`);
  },
};

const noOpController = new Proxy({}, {
  get: () => (req, res) => res.status(200).json({}),
});
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../config/db' && parent.filename === controllerPath) return db;
  if (parent.filename === publicRoutesPath && request === '../controllers/issueController') return noOpController;
  if (parent.filename === publicRoutesPath && request === '../controllers/exportController') return noOpController;
  if (parent.filename === publicRoutesPath && request === '../controllers/searchController') return noOpController;
  if (parent.filename === publicRoutesPath && request === '../controllers/citationController') return noOpController;
  if (parent.filename === managementRoutesPath && request === '../middlewares/authMiddleware') {
    return (req, res, next) => {
      const role = req.headers['x-test-role'];
      if (!role) return res.status(401).json({ message: 'Authentication required.' });
      req.user = { id: 'test-admin', role };
      return next();
    };
  }
  if (parent.filename === managementRoutesPath && request === '../middlewares/auditMiddleware') {
    return () => (req, res, next) => next();
  }
  return originalLoad.call(this, request, parent, isMain);
};
const publicRoutes = require(publicRoutesPath);
const managementRoutes = require(managementRoutesPath);
Module._load = originalLoad;

function resetState() {
  state.calls = [];
  state.settings = {
    journal_name: 'Mundo FESC',
    tagline: 'Revista científica',
    issn: '',
    description: 'Revista científica de la FESC.',
    scope: 'Investigación y reflexión académica.',
    editorial_committee: '',
    author_guidelines: '',
    contact_email: '',
    featured_notice: '',
    primary_contact_name: '',
    primary_contact_email: '',
    primary_contact_phone: '',
    primary_contact_affiliation: '',
    primary_contact_address: '',
    technical_contact_name: '',
    technical_contact_email: '',
    technical_contact_phone: '',
    editorial_policies: '[{"title":"Peer review","content":"Double blind","is_active":true,"display_order":0}]',
    updated_at: '2026-01-01 00:00:00',
  };
}

async function withServer(run) {
  const app = express();
  app.use(express.json());
  app.use('/api/public', publicRoutes);
  app.use('/api/site-settings', managementRoutes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const validSettings = {
  journal_name: 'Mundo FESC',
  tagline: 'Ciencia para transformar',
  issn: '1234-5678',
  description: 'Descripción actualizada.',
  scope: 'Alcance actualizado.',
  editorial_committee: 'Equipo editorial.',
  author_guidelines: 'Directrices actualizadas.',
  contact_email: 'revista@example.org',
  featured_notice: 'Convocatoria abierta.',
  primary_contact_name: 'Comité Editorial',
  primary_contact_email: 'editorial@example.org',
  primary_contact_phone: '+57 607 555 0101',
  primary_contact_affiliation: 'Fundación de Estudios Superiores Comfanorte',
  primary_contact_address: 'Cúcuta, Colombia',
  technical_contact_name: 'Mesa de ayuda',
  technical_contact_email: 'soporte@example.org',
  technical_contact_phone: '+57 607 555 0102',
  editorial_policies: [
    { title: 'Revisión por pares', content: 'Evaluación doble ciego.', is_active: true, display_order: 0 },
  ],
};

test('public site settings are readable without authentication', async () => {
  resetState();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/public/site-settings`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.settings.journal_name, 'Mundo FESC');
    assert.equal(body.settings.tagline, 'Revista científica');
  });
});

test('site settings management rejects unauthenticated and non-admin users', async () => {
  resetState();
  await withServer(async (baseUrl) => {
    const unauthenticated = await fetch(`${baseUrl}/site-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validSettings),
    });
    const editor = await fetch(`${baseUrl}/site-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'editor' },
      body: JSON.stringify(validSettings),
    });
    const author = await fetch(`${baseUrl}/site-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'author' },
      body: JSON.stringify(validSettings),
    });
    const nonAdminRead = await fetch(`${baseUrl}/site-settings`, {
      headers: { 'X-Test-Role': 'editor' },
    });

    assert.equal(unauthenticated.status, 401);
    assert.equal(editor.status, 403);
    assert.equal(author.status, 403);
    assert.equal(nonAdminRead.status, 403);
    assert.equal(state.calls.length, 0);
  });
});

test('admin can read current site settings', async () => {
  resetState();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/site-settings`, {
      headers: { 'X-Test-Role': 'admin' },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.settings.journal_name, 'Mundo FESC');
  });
});

test('admin can update site settings and receives the persisted values', async () => {
  resetState();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/site-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'admin' },
      body: JSON.stringify(validSettings),
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.settings.tagline, validSettings.tagline);
    assert.equal(body.settings.featured_notice, validSettings.featured_notice);
    assert.equal(body.settings.primary_contact_email, validSettings.primary_contact_email);
    assert.deepEqual(body.settings.editorial_policies, validSettings.editorial_policies);
    assert.equal(state.calls.filter((call) => call.sql.startsWith('update site_settings')).length, 1);
  });

  test('site settings reject malformed editorial policies and support emails', async () => {
    resetState();
    await withServer(async (baseUrl) => {
      const invalidPolicies = await fetch(`${baseUrl}/site-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'admin' },
        body: JSON.stringify({ ...validSettings, editorial_policies: [{ title: ' ', content: '', is_active: true, display_order: 0 }] }),
      });
      const invalidSupportEmail = await fetch(`${baseUrl}/site-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'admin' },
        body: JSON.stringify({ ...validSettings, technical_contact_email: 'not-an-email' }),
      });

      assert.equal(invalidPolicies.status, 400);
      assert.equal(invalidSupportEmail.status, 400);
      assert.equal(state.calls.filter((call) => call.sql.startsWith('update site_settings')).length, 0);
    });
  });
});

test('site settings reject invalid contact emails', async () => {
  resetState();
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/site-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Test-Role': 'admin' },
      body: JSON.stringify({ ...validSettings, contact_email: 'correo-invalido' }),
    });

    assert.equal(response.status, 400);
    assert.equal(state.calls.length, 0);
  });
});
