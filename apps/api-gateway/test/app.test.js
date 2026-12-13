'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');
const { createLogger } = require('../src/logger');
const { createMetrics } = require('../src/metrics');

const SECRET = 'jwt-secret-for-tests';
const token = (role, id = 5) => jwt.sign({ role }, SECRET, { subject: String(id), issuer: 'test', expiresIn: '5m' });

async function withGateway(fn) {
  const seen = [];
  const upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => upstream.listen(0, r));
  const url = `http://127.0.0.1:${upstream.address().port}`;
  const config = {
    jwtSecret: SECRET, jwtIssuer: 'test', internalToken: 'internal-token', corsOrigins: ['http://shop.dev.local:8081'],
    rateLimitPerMinute: 1000, authRateLimitPerMinute: 3, upstreamTimeoutMs: 2000,
    upstreams: { auth: url, products: url, orders: url, payments: url },
  };
  const app = createApp({ config, logger: createLogger('test', 'error'), metrics: createMetrics('test'), lifecycle: { shuttingDown: false } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { method = 'GET', body, headers = {} } = {}) => fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined,
  });
  try { await fn(call, seen); } finally { server.close(); upstream.close(); }
}

test('public product listing is forwarded with the internal token and query string', async () => {
  await withGateway(async (call, seen) => {
    const res = await call('/api/products?q=desk&limit=5');
    assert.equal(res.status, 200);
    assert.equal(seen[0].url, '/products?q=desk&limit=5');
    assert.equal(seen[0].headers['x-internal-token'], 'internal-token');
  });
});

test('protected routes need a valid JWT; forged identity headers are ignored', async () => {
  await withGateway(async (call, seen) => {
    assert.equal((await call('/api/orders')).status, 401);
    assert.equal((await call('/api/orders', { headers: { authorization: 'Bearer garbage' } })).status, 401);

    const forged = await call('/api/orders', { headers: { 'x-user-id': '1', 'x-user-role': 'admin' } });
    assert.equal(forged.status, 401);
    assert.equal(seen.length, 0);

    const ok = await call('/api/orders', { headers: { authorization: `Bearer ${token('customer', 42)}`, 'x-user-role': 'admin' } });
    assert.equal(ok.status, 200);
    assert.equal(seen[0].headers['x-user-id'], '42');
    assert.equal(seen[0].headers['x-user-role'], 'customer');
  });
});

test('admin-only routes return 403 for customers', async () => {
  await withGateway(async (call, seen) => {
    const auth = (role) => ({ authorization: `Bearer ${token(role)}` });
    const body = { name: 'x', priceCents: 1 };
    assert.equal((await call('/api/products', { method: 'POST', body, headers: auth('customer') })).status, 403);
    assert.equal((await call('/api/products', { method: 'POST', body, headers: auth('admin') })).status, 200);
    assert.equal(seen.length, 1);
  });
});

test('internal-only endpoints are not exposed', async () => {
  await withGateway(async (call, seen) => {
    const auth = { authorization: `Bearer ${token('admin')}` };
    assert.equal((await call('/api/products/1/reserve', { method: 'POST', body: { quantity: 1 }, headers: auth })).status, 404);
    assert.equal((await call('/api/payments', { method: 'POST', body: {}, headers: auth })).status, 404);
    assert.equal((await call('/api/products/abc')).status, 404);
    assert.equal(seen.length, 0);
  });
});

test('auth endpoints are rate limited more strictly', async () => {
  await withGateway(async (call) => {
    const statuses = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await call('/api/auth/login', { method: 'POST', body: { email: 'a@b.co', password: 'x' } })).status);
    assert.deepEqual(statuses, [200, 200, 200, 429, 429]);
  });
});

test('CORS allows only configured origins; health needs no auth', async () => {
  await withGateway(async (call) => {
    const allowed = await call('/api/products', { headers: { origin: 'http://shop.dev.local:8081' } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://shop.dev.local:8081');
    const denied = await call('/api/products', { headers: { origin: 'http://evil.example' } });
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
    assert.equal((await call('/healthz')).status, 200);
    assert.equal((await call('/readyz')).status, 200);
  });
});

test('arrays are rejected as request bodies', async () => {
  await withGateway(async (call, seen) => {
    const res = await call('/api/orders', { method: 'POST', body: [1, 2], headers: { authorization: `Bearer ${token('customer')}` } });
    assert.equal(res.status, 400);
    assert.equal(seen.length, 0);
  });
});
