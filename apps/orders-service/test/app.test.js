'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { createLogger } = require('../src/logger');
const { createMetrics } = require('../src/metrics');
const { AppError } = require('../src/errors');

const config = { internalToken: 'internal-token' };

function setup({ paymentOutcome = 'PAID', paymentThrows = false } = {}) {
  const orders = [];
  const stock = new Map([[1, 5], [2, 1]]);
  const catalogProducts = { 1: { id: 1, name: 'Keyboard', priceCents: 1000 }, 2: { id: 2, name: 'Mouse', priceCents: 500 } };
  const published = [];
  const repo = {
    async create({ userId, items, totalCents }) { const o = { id: orders.length + 1, userId, items, totalCents, status: 'PENDING' }; orders.push(o); return { ...o }; },
    async get(id) { const o = orders.find((x) => x.id === id); return o && { ...o }; },
    async list({ userId }) { return orders.filter((o) => !userId || o.userId === userId); },
    async updateStatus(id, status, ref) { const o = orders.find((x) => x.id === id); o.status = status; if (ref) o.paymentReference = ref; return { ...o }; },
    async ping() {},
  };
  const catalog = {
    async getProduct(id) { const p = catalogProducts[id]; if (!p) throw new AppError(404, 'Product not found', 'not_found'); return { ...p, stock: stock.get(id) }; },
    async reserve(id, q) { if (stock.get(id) < q) throw new AppError(409, 'Insufficient stock', 'insufficient_stock'); stock.set(id, stock.get(id) - q); },
    async release(id, q) { stock.set(id, stock.get(id) + q); },
  };
  const events = { async publish(key, payload) { published.push({ key, payload }); } };
  let serverRef;
  const payments = {
    async charge({ orderId }) {
      if (paymentThrows) throw new Error('payments down');
      // emulate the payments-service callback
      await fetch(`${serverRef}/orders/${orderId}/status`, {
        method: 'PATCH', headers: { 'content-type': 'application/json', 'x-internal-token': 'internal-token' },
        body: JSON.stringify({ status: paymentOutcome, paymentReference: 'PAY-TEST' }),
      });
    },
  };
  const app = createApp({ config, logger: createLogger('test', 'error'), metrics: createMetrics('test'), repo, catalog, payments, events, lifecycle: { shuttingDown: false } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  serverRef = base;
  const call = (path, { method = 'GET', body, user = { id: 1, role: 'customer' }, headers = {} } = {}) => fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-internal-token': 'internal-token', ...(user ? { 'x-user-id': String(user.id), 'x-user-role': user.role } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { call, server, orders, stock, published };
}

test('happy path: order is created, paid and events are published', async () => {
  const { call, server, stock, published } = setup();
  try {
    const res = await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 2 }, { productId: 1, quantity: 1 }] } });
    assert.equal(res.status, 201);
    const { order } = await res.json();
    assert.equal(order.status, 'PAID');
    assert.equal(order.totalCents, 3000);
    assert.equal(order.items.length, 1); // duplicate lines merged
    assert.equal(stock.get(1), 2);
    assert.deepEqual(published.map((p) => p.key), ['order.created', 'order.paid']);
  } finally { server.close(); }
});

test('failed payment releases stock and marks the order PAYMENT_FAILED', async () => {
  const { call, server, stock, orders } = setup({ paymentOutcome: 'PAYMENT_FAILED' });
  try {
    const res = await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 2 }] } });
    assert.equal(res.status, 201);
    assert.equal(orders[0].status, 'PAYMENT_FAILED');
    assert.equal(stock.get(1), 5);
  } finally { server.close(); }
});

test('payments service outage returns 502 and compensates', async () => {
  const { call, server, stock, orders } = setup({ paymentThrows: true });
  try {
    const res = await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 2 }] } });
    assert.equal(res.status, 502);
    assert.equal(orders[0].status, 'PAYMENT_FAILED');
    assert.equal(stock.get(1), 5);
  } finally { server.close(); }
});

test('insufficient stock, validation and unknown product', async () => {
  const { call, server } = setup();
  try {
    assert.equal((await call('/orders', { method: 'POST', body: { items: [{ productId: 2, quantity: 2 }] } })).status, 409);
    assert.equal((await call('/orders', { method: 'POST', body: { items: [] } })).status, 400);
    assert.equal((await call('/orders', { method: 'POST', body: { items: [{ productId: 99, quantity: 1 }] } })).status, 404);
    assert.equal((await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 1 }] }, user: null })).status, 401);
  } finally { server.close(); }
});

test('users only see their own orders; status changes are admin-only for users', async () => {
  const { call, server } = setup();
  try {
    await call('/orders', { method: 'POST', body: { items: [{ productId: 1, quantity: 1 }] }, user: { id: 1, role: 'customer' } });
    assert.equal((await call('/orders/1', { user: { id: 2, role: 'customer' } })).status, 404);
    assert.equal((await call('/orders/1', { user: { id: 1, role: 'customer' } })).status, 200);
    assert.equal((await (await call('/orders', { user: { id: 2, role: 'customer' } })).json()).items.length, 0);
    assert.equal((await (await call('/orders', { user: { id: 9, role: 'admin' } })).json()).items.length, 1);
    assert.equal((await call('/orders/1/status', { method: 'PATCH', body: { status: 'SHIPPED' }, user: { id: 1, role: 'customer' } })).status, 403);
    assert.equal((await call('/orders/1/status', { method: 'PATCH', body: { status: 'SHIPPED' }, user: { id: 9, role: 'admin' } })).status, 200);
    assert.equal((await call('/orders/1/status', { method: 'PATCH', body: { status: 'PENDING' }, user: { id: 9, role: 'admin' } })).status, 409);
  } finally { server.close(); }
});
