const assert = require('node:assert/strict');
const http = require('node:http');
const Module = require('node:module');
const test = require('node:test');
const express = require('express');
const jwt = require('jsonwebtoken');

const controllerPath = require.resolve('../src/controllers/visitsController');
const middlewarePath = require.resolve('../src/middlewares/authMiddleware');
const state = { calls: [] };
const db = {
  async query(sql, values = []) {
    const normalizedSql = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    state.calls.push({ sql: normalizedSql, values });

    if (normalizedSql.startsWith('insert into page_visits')) return [{ insertId: 1 }];
    if (normalizedSql.includes('count(*) as total') && normalizedSql.includes('date_sub')) {
      return [[{ total: '7' }]];
    }
    if (normalizedSql.startsWith('select count(*) as total')) return [[{ total: '24' }]];
    if (normalizedSql.includes('as device') && normalizedSql.includes('group by device_category')) {
      return [[
        { device: 'mobile', views: '12' },
        { device: 'desktop', views: '8' },
        { device: 'tablet', views: '4' },
      ]];
    }
    if (normalizedSql.includes('group by country, city, language')) {
      return [[{ country: 'CO', city: 'Cúcuta', language: 'es-co', views: '5' }]];
    }
    if (normalizedSql.includes('group by country, city')) {
      return [[{ country: 'CO', city: 'Cúcuta', views: '8' }]];
    }
    if (normalizedSql.includes('group by country') && normalizedSql.includes('where country')) {
      return [[{ country: 'CO', views: '15' }]];
    }
    if (normalizedSql.includes('group by language')) {
      return [[{ language: 'es-co', views: '18' }]];
    }
    throw new Error(`Consulta no contemplada en la prueba: ${normalizedSql}`);
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../config/db' && parent.filename === controllerPath) return db;
  if (request === '../config/db' && parent.filename === middlewarePath) {
    return {
      async query(sql, values = []) {
        if (sql.includes('SELECT id, role, email, is_active FROM users')) {
          const id = values[0];
          return [[{ id, role: id.split('-')[0], email: `${id}@example.org`, is_active: 1 }]];
        }
        throw new Error(`Consulta de autenticación no contemplada: ${sql}`);
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};
const visitRoutes = require('../src/routes/visitRoutes');
const statisticsRoutes = require('../src/routes/statisticsRoutes');
Module._load = originalLoad;

const app = express();
app.use(express.json());
app.use('/api/public/visits', visitRoutes);
app.use('/api/statistics', statisticsRoutes);
let server;
let baseUrl;
const originalJwtSecret = process.env.JWT_SECRET;
const testSecret = 'page-visit-route-tests-secret';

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

function tokenFor(role) {
  return jwt.sign({ id: `${role}-1`, role }, testSecret);
}

test('public visit records route and derived request metadata without storing the IP', async () => {
  state.calls = [];
  const response = await fetch(`${baseUrl}/api/public/visits`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
      'Accept-Language': 'es-CO,es;q=0.9,en;q=0.8',
      'X-Geo-Region': 'Norte de Santander',
      'X-Geo-City': 'Cúcuta',
      'X-Forwarded-For': '203.0.113.10',
    },
    body: JSON.stringify({ path: '/public/issues/3' }),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { recorded: true });
  assert.equal(state.calls.length, 1);
  assert.match(state.calls[0].sql, /insert into page_visits/);
  assert.deepEqual(state.calls[0].values, [
    '/public/issues/3',
    'Norte de Santander',
    'Cúcuta',
    'tablet',
    'es-co',
  ]);
  assert.doesNotMatch(state.calls[0].sql, /ip_address/);
});

test('public visit classifies mobile and desktop user agents', async () => {
  state.calls = [];
  for (const [userAgent, expectedDevice] of [
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 'mobile'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'desktop'],
  ]) {
    const response = await fetch(`${baseUrl}/api/public/visits`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent },
      body: JSON.stringify({ path: '/' }),
    });
    assert.equal(response.status, 201);
    assert.equal(state.calls.at(-1).values[3], expectedDevice);
  }
});

test('public visit rejects invalid paths', async () => {
  state.calls = [];
  const response = await fetch(`${baseUrl}/api/public/visits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: '//outside.example/path' }),
  });

  assert.equal(response.status, 400);
  assert.equal(state.calls.length, 0);
});

test('visit summary requires editorial authentication and returns bounded aggregates', async () => {
  state.calls = [];
  const anonymousResponse = await fetch(`${baseUrl}/api/statistics/visits`);
  assert.equal(anonymousResponse.status, 401);

  const reviewerResponse = await fetch(`${baseUrl}/api/statistics/visits`, {
    headers: { Authorization: `Bearer ${tokenFor('reviewer')}` },
  });
  assert.equal(reviewerResponse.status, 403);
  assert.equal(state.calls.length, 0);

  const response = await fetch(`${baseUrl}/api/statistics/visits`, {
    headers: { Authorization: `Bearer ${tokenFor('editor')}` },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    totalVisits: 24,
    visitsLast30Days: 7,
    countries: [{ country: 'CO', views: 15 }],
    cities: [{ country: 'CO', city: 'Cúcuta', views: 8 }],
    devices: [
      { device: 'mobile', views: 12 },
      { device: 'desktop', views: 8 },
      { device: 'tablet', views: 4 },
    ],
    languages: [{ language: 'es-co', views: 18 }],
    locations: [{ country: 'CO', city: 'Cúcuta', language: 'es-co', views: 5 }],
  });
  assert.equal(state.calls.length, 7);
  assert.ok(state.calls.some(({ sql }) => sql.includes('interval 30 day')));
  assert.ok(state.calls.some(({ sql }) => sql.includes('limit 8')));
  assert.ok(state.calls.some(({ sql }) => sql.includes('limit 5')));
});

test('public visit summary is available without authentication', async () => {
  state.calls = [];
  const response = await fetch(`${baseUrl}/api/public/visits`);

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.totalVisits, 24);
  assert.equal(body.visitsLast30Days, 7);
  assert.equal(body.countries[0].country, 'CO');
  assert.equal(body.devices.length, 3);
  assert.equal(body.languages[0].language, 'es-co');
  assert.ok(state.calls.every(({ sql }) => sql.includes('page_visits')));
});
