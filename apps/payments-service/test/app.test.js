'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, decide } = require('../src/app');
const { createLogger } = require('../src/logger');
const { createMetrics } = require('../src/metrics');

const config = { internalToken: 'internal-token', maxAmountCents: 100000, failureRatePercent: 0 };

function fakeRepo() {
  const rows = [];
  return {
    rows,
    async create(p) { const r = { id: rows.length + 1, ...p }; rows.push(r); return r; },
    async listByOrder(orderId) { return rows.filter((r) => r.orderId === orderId); },
    async ping() {},
  };
}

async function withServer(fn, { ordersFails = false } = {}) {
  const repo = fakeRepo();
  const callbacks = [];
  const orders = { async updateStatus(id, body) { if (ordersFails) throw new Error('down'); callbacks.push({ id, ...body }); } };
  const app = createApp({ config, logger: createLogger('test', 'error'), metrics: createMetrics('test'), repo, orders, lifecycle: { shuttingDown: false } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { method = 'GET', body, headers = {} } = {}) => fetch(base + path, {
    method, headers: { 'content-type': 'application/json', 'x-internal-token': 'internal-token', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  try { await fn(call, { repo, callbacks }); } finally { server.close(); }
}

test('successful payment is stored and reported to orders', async () => {
  await withServer(async (call, { callbacks }) => {
    const res = await call('/payments', { method: 'POST', body: { orderId: 7, userId: 3, amountCents: 5000 } });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.match(body.payment.reference, /^PAY-[0-9A-F]{12}$/);
    assert.equal(body.payment.status, 'SUCCEEDED');
    assert.equal(body.callbackDelivered, true);
    assert.deepEqual(callbacks[0], { id: 7, status: 'PAID', paymentReference: body.payment.reference });
  });
});

test('amount above the limit is declined', async () => {
  await withServer(async (call, { callbacks }) => {
    const body = await (await call('/payments', { method: 'POST', body: { orderId: 8, userId: 3, amountCents: 100001 } })).json();
    assert.equal(body.payment.status, 'FAILED');
    assert.equal(callbacks[0].status, 'PAYMENT_FAILED');
  });
});

test('callback failure does not lose the payment record', async () => {
  await withServer(async (call, { repo }) => {
    const body = await (await call('/payments', { method: 'POST', body: { orderId: 9, userId: 3, amountCents: 100 } })).json();
    assert.equal(body.callbackDelivered, false);
    assert.equal(repo.rows.length, 1);
  }, { ordersFails: true });
});

test('validation and access control', async () => {
  await withServer(async (call) => {
    assert.equal((await call('/payments', { method: 'POST', body: { orderId: 1, userId: 1, amountCents: 0 } })).status, 400);
    assert.equal((await call('/payments', { method: 'POST', body: { orderId: 1 }, headers: { 'x-internal-token': 'bad' } })).status, 401);
    await call('/payments', { method: 'POST', body: { orderId: 5, userId: 2, amountCents: 100 } });
    const other = await (await call('/payments/order/5', { headers: { 'x-user-id': '99', 'x-user-role': 'customer' } })).json();
    assert.equal(other.items.length, 0);
    const owner = await (await call('/payments/order/5', { headers: { 'x-user-id': '2', 'x-user-role': 'customer' } })).json();
    assert.equal(owner.items.length, 1);
  });
});

test('decide() honours simulated failure rate', () => {
  assert.equal(decide({ maxAmountCents: 10, failureRatePercent: 100 }, 5, () => 0.5).status, 'FAILED');
  assert.equal(decide({ maxAmountCents: 10, failureRatePercent: 0 }, 5, () => 0).status, 'SUCCEEDED');
});
