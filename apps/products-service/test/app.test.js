'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createLogger } = require('../src/logger');
const { createMetrics } = require('../src/metrics');
const { AppError } = require('../src/errors');

const config = { internalToken: 'internal-token', cacheTtlSeconds: 60 };

function fakeRepo() {
  const items = [];
  let seq = 0;
  return {
    items,
    async list({ q, category }) {
      return items.filter((p) => (!q || p.name.toLowerCase().includes(q.toLowerCase())) && (!category || p.category === category));
    },
    async get(id) { return items.find((p) => p.id === id); },
    async create(p) { const row = { id: ++seq, ...p }; items.push(row); return row; },
    async update(id, p) { const i = items.findIndex((x) => x.id === id); if (i < 0) return undefined; items[i] = { id, ...p }; return items[i]; },
    async remove(id) { const i = items.findIndex((x) => x.id === id); if (i < 0) return false; items.splice(i, 1); return true; },
    async reserve(id, q) {
      const p = items.find((x) => x.id === id);
      if (!p) throw new AppError(404, 'Product not found', 'not_found');
      if (p.stock < q) throw new AppError(409, 'Insufficient stock', 'insufficient_stock');
      p.stock -= q; return p;
    },
    async release(id, q) { const p = items.find((x) => x.id === id); p.stock += q; return p; },
    async ping() {},
  };
}

function fakeCache() {
  const store = new Map();
  let version = 0;
  return {
    async version() { return String(version); },
    async get(k) { return store.get(k) || null; },
    async set(k, v) { store.set(k, v); },
    async bump() { version += 1; },
  };
}

async function withServer(fn) {
  const repo = fakeRepo();
  const app = createApp({ config, logger: createLogger('test', 'error'), metrics: createMetrics('test'), repo, cache: fakeCache(), lifecycle: { shuttingDown: false } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { method = 'GET', body, role, headers = {} } = {}) => fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json', 'x-internal-token': 'internal-token',
      ...(role ? { 'x-user-id': '1', 'x-user-role': role } : {}), ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  try { await fn(call, repo); } finally { server.close(); }
}

const product = { name: 'Keyboard', priceCents: 8999, stock: 5, category: 'Electronics' };

test('only admins can create products; list is cached and invalidated on write', async () => {
  await withServer(async (call) => {
    assert.equal((await call('/products', { method: 'POST', body: product, role: 'customer' })).status, 403);
    assert.equal((await call('/products', { method: 'POST', body: product })).status, 401);

    const created = await call('/products', { method: 'POST', body: product, role: 'admin' });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).product.category, 'electronics');

    const first = await call('/products');
    assert.equal(first.headers.get('x-cache'), 'MISS');
    assert.equal((await first.json()).items.length, 1);
    assert.equal((await call('/products')).headers.get('x-cache'), 'HIT');

    await call('/products', { method: 'POST', body: { ...product, name: 'Mouse' }, role: 'admin' });
    const after = await call('/products');
    assert.equal(after.headers.get('x-cache'), 'MISS');
    assert.equal((await after.json()).items.length, 2);
  });
});

test('validation rejects bad payloads and ids', async () => {
  await withServer(async (call) => {
    assert.equal((await call('/products', { method: 'POST', body: { name: '', priceCents: -1 }, role: 'admin' })).status, 400);
    assert.equal((await call('/products/abc')).status, 400);
    assert.equal((await call('/products/999')).status, 404);
  });
});

test('search filters, update and delete', async () => {
  await withServer(async (call) => {
    await call('/products', { method: 'POST', body: product, role: 'admin' });
    await call('/products', { method: 'POST', body: { name: 'Desk Mat', priceCents: 3999, category: 'office' }, role: 'admin' });
    assert.equal((await (await call('/products?q=desk')).json()).items.length, 1);
    assert.equal((await (await call('/products?category=electronics')).json()).items.length, 1);
    const upd = await call('/products/1', { method: 'PUT', body: { ...product, priceCents: 7999 }, role: 'admin' });
    assert.equal((await upd.json()).product.priceCents, 7999);
    assert.equal((await call('/products/1', { method: 'DELETE', role: 'admin' })).status, 204);
    assert.equal((await call('/products/1')).status, 404);
  });
});

test('stock reservation refuses to oversell', async () => {
  await withServer(async (call) => {
    await call('/products', { method: 'POST', body: product, role: 'admin' });
    assert.equal((await call('/products/1/reserve', { method: 'POST', body: { quantity: 3 } })).status, 200);
    assert.equal((await call('/products/1/reserve', { method: 'POST', body: { quantity: 3 } })).status, 409);
    assert.equal((await call('/products/1/release', { method: 'POST', body: { quantity: 3 } })).status, 200);
    assert.equal((await call('/products/1/reserve', { method: 'POST', body: { quantity: 0 } })).status, 400);
  });
});
